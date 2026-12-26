/**
 * Next 16 (output: "export") grava os dados de navegação por segmento em pastas
 * (ex.: app/cartoes/__next.app/cartoes/__PAGE__.txt), mas o navegador os pede com pontos
 * (app/cartoes/__next.app.cartoes.__PAGE__.txt). Sem a cópia, a troca de tela recebe 404 e a página fica vazia.
 * Este passo copia cada arquivo para o nome com pontos, para funcionar em qualquer servidor estático.
 */
import fs from "node:fs";
import path from "node:path";

const out = path.resolve(process.argv[2] ?? "out");
let copied = 0;

function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!e.isDirectory() || e.name === "_next") continue;
    const full = path.join(dir, e.name);
    if (e.name.startsWith("__next.")) flatten(dir, full, [e.name]);
    else walk(full);
  }
}

function flatten(base, dir, parts) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) flatten(base, full, [...parts, e.name]);
    else {
      fs.copyFileSync(full, path.join(base, [...parts, e.name].join(".")));
      copied++;
    }
  }
}

walk(out);
console.log(`flatten-segments: ${copied} arquivo(s) de navegação copiados`);
