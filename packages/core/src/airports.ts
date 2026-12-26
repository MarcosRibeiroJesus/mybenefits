import type { LatLng } from "./types";

export interface Airport extends LatLng {
  iata: string;
  name: string;
  city: string;
  /** Raio que cobre o sítio aeroportuário, em metros. */
  radiusM: number;
}

/**
 * Principais aeroportos brasileiros. Coordenadas aproximadas do terminal,
 * usadas só para saber se o usuário está no aeroporto.
 */
export const AIRPORTS: Airport[] = [
  { iata: "GRU", name: "Aeroporto Internacional de Guarulhos", city: "Guarulhos", lat: -23.4356, lng: -46.4731, radiusM: 3000 },
  { iata: "CGH", name: "Aeroporto de Congonhas", city: "São Paulo", lat: -23.6261, lng: -46.6564, radiusM: 1500 },
  { iata: "VCP", name: "Aeroporto Internacional de Viracopos", city: "Campinas", lat: -23.0074, lng: -47.1345, radiusM: 2500 },
  { iata: "GIG", name: "Aeroporto Internacional do Galeão", city: "Rio de Janeiro", lat: -22.809, lng: -43.2506, radiusM: 3000 },
  { iata: "SDU", name: "Aeroporto Santos Dumont", city: "Rio de Janeiro", lat: -22.9105, lng: -43.1631, radiusM: 1200 },
  { iata: "BSB", name: "Aeroporto Internacional de Brasília", city: "Brasília", lat: -15.8711, lng: -47.9186, radiusM: 2500 },
  { iata: "CNF", name: "Aeroporto Internacional de Confins", city: "Belo Horizonte", lat: -19.6244, lng: -43.9719, radiusM: 2500 },
  { iata: "POA", name: "Aeroporto Internacional Salgado Filho", city: "Porto Alegre", lat: -29.9944, lng: -51.1714, radiusM: 2000 },
  { iata: "CWB", name: "Aeroporto Internacional Afonso Pena", city: "Curitiba", lat: -25.5285, lng: -49.1758, radiusM: 2000 },
  { iata: "FLN", name: "Aeroporto Internacional de Florianópolis", city: "Florianópolis", lat: -27.6703, lng: -48.5525, radiusM: 2000 },
  { iata: "SSA", name: "Aeroporto Internacional de Salvador", city: "Salvador", lat: -12.9086, lng: -38.3225, radiusM: 2500 },
  { iata: "REC", name: "Aeroporto Internacional do Recife", city: "Recife", lat: -8.1265, lng: -34.9236, radiusM: 2000 },
  { iata: "FOR", name: "Aeroporto Internacional de Fortaleza", city: "Fortaleza", lat: -3.7763, lng: -38.5326, radiusM: 2000 },
  { iata: "BEL", name: "Aeroporto Internacional de Belém", city: "Belém", lat: -1.3792, lng: -48.4763, radiusM: 2000 },
  { iata: "MAO", name: "Aeroporto Internacional de Manaus", city: "Manaus", lat: -3.0386, lng: -60.0497, radiusM: 2500 },
  { iata: "GYN", name: "Aeroporto de Goiânia", city: "Goiânia", lat: -16.6320, lng: -49.2207, radiusM: 1500 },
  { iata: "VIX", name: "Aeroporto de Vitória", city: "Vitória", lat: -20.2581, lng: -40.2864, radiusM: 1500 },
  { iata: "NAT", name: "Aeroporto Internacional de Natal", city: "São Gonçalo do Amarante", lat: -5.7681, lng: -35.3761, radiusM: 2000 },
];
