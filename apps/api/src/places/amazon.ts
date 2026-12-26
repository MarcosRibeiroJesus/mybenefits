import { GeoPlacesClient, GeocodeCommand, SearchTextCommand } from "@aws-sdk/client-geo-places";
import { distanceMeters, type LatLng, type Place, type PlacesProvider } from "@mybenefits/core";

/**
 * Amazon Location Service (fatura AWS, autenticação por IAM da Lambda).
 * Resultados são usados na hora e nunca guardados (uso "single use").
 */
export class AmazonLocationPlaces implements PlacesProvider {
  private client: GeoPlacesClient;
  private cache = new Map<string, { at: number; places: Place[] }>();

  constructor(region: string) {
    this.client = new GeoPlacesClient({ region });
  }

  async searchChain(chain: string, center: LatLng, radiusM: number): Promise<Place[]> {
    // Cache curto por célula de ~1 km para não repetir a mesma consulta em sequência.
    const cell = `${chain}|${center.lat.toFixed(2)}|${center.lng.toFixed(2)}|${radiusM}`;
    const hit = this.cache.get(cell);
    if (hit && Date.now() - hit.at < 5 * 60_000) return hit.places;

    const res = await this.client.send(
      new SearchTextCommand({
        QueryText: chain,
        MaxResults: 10,
        Filter: { Circle: { Center: [center.lng, center.lat], Radius: radiusM }, IncludeCountries: ["BRA"] },
        Language: "pt-BR",
      }),
    );
    const wanted = normalize(chain);
    const places: Place[] = (res.ResultItems ?? [])
      .filter((r) => r.Position && r.Position.length === 2 && normalize(r.Title ?? "").includes(wanted))
      .map((r) => {
        const position = { lng: r.Position![0]!, lat: r.Position![1]! };
        return { name: r.Title ?? chain, address: r.Address?.Label ?? "", position, distanceM: Math.round(distanceMeters(center, position)) };
      })
      .filter((p) => p.distanceM <= radiusM)
      .sort((a, b) => a.distanceM - b.distanceM);
    this.cache.set(cell, { at: Date.now(), places });
    return places;
  }

  async geocode(query: string): Promise<{ label: string; position: LatLng } | null> {
    const res = await this.client.send(
      new GeocodeCommand({ QueryText: query, MaxResults: 1, Filter: { IncludeCountries: ["BRA"] }, Language: "pt-BR" }),
    );
    const r = res.ResultItems?.[0];
    if (!r?.Position || r.Position.length !== 2) return null;
    return { label: r.Address?.Label ?? r.Title ?? query, position: { lng: r.Position[0]!, lat: r.Position[1]! } };
  }
}

/**
 * Geocodificação para GUARDAR a coordenada (endereços da curadoria). O Amazon Location só permite
 * armazenar o resultado com IntendedUse "Storage", cobrado à parte do uso imediato.
 */
export async function geocodeForStorage(region: string, address: string): Promise<LatLng | null> {
  const client = new GeoPlacesClient({ region });
  const res = await client.send(
    new GeocodeCommand({ QueryText: address, MaxResults: 1, Filter: { IncludeCountries: ["BRA"] }, Language: "pt-BR", IntendedUse: "Storage" }),
  );
  const r = res.ResultItems?.[0];
  if (!r?.Position || r.Position.length !== 2) return null;
  return { lng: r.Position[0]!, lat: r.Position[1]! };
}

function normalize(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}
