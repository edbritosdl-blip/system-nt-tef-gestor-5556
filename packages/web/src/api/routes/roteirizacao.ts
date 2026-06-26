import { Hono } from "hono";
import { db } from "../database";
import * as schema from "../database/schema";
import { eq, and, desc, sql, gte, lt, inArray } from "drizzle-orm";
import { requireAuth } from "../middleware/auth";
import * as XLSX from "xlsx";

// ─── Jobs em background (geocodificação assíncrona) ─────────────────────────
const otimizacaoJobs = new Map<number, { status: "running" | "done" | "error"; geocoded: number; total: number; error?: string }>();

// ─── Helper: Geocode via Nominatim ────────────────────────────────────────────
async function geocodeAddress(address: string): Promise<{ lat: number; lng: number } | null> {
  try {
    const encoded = encodeURIComponent(address);
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?q=${encoded}&format=json&limit=1&countrycodes=br`,
      { headers: { "User-Agent": "GestorNT-TEF/1.0 (gestor@novotempo.com.br)" }, signal: AbortSignal.timeout(8000) }
    );
    const data = await res.json() as any[];
    if (data && data.length > 0) {
      return { lat: parseFloat(data[0].lat), lng: parseFloat(data[0].lon) };
    }
  } catch {}
  return null;
}

// ─── Helper: Nearest-Neighbor Route Optimization (respects priority + time windows) ──
// Priority 1 = highest → visited before lower priority stops
// Time windows: if janelaInicio set, parada gets ordered to respect window order
function nearestNeighbor(
  paradas: {
    id: number;
    lat: number | null;
    lng: number | null;
    prioridade?: number | null;
    janelaInicio?: string | null;
    janelaFim?: string | null;
  }[],
  origem: { lat: number; lng: number }
): number[] {
  if (paradas.length === 0) return [];

  // Parse time window to minutes since midnight
  const parseTime = (t: string | null | undefined): number | null => {
    if (!t) return null;
    const [h, m] = t.split(":").map(Number);
    if (isNaN(h)) return null;
    return h * 60 + (m || 0);
  };

  // Separate paradas with time windows → must be visited in window order
  const comJanela    = paradas.filter(p => parseTime(p.janelaInicio) !== null);
  const semJanela    = paradas.filter(p => parseTime(p.janelaInicio) === null);

  // Sort windowed paradas by window start time, then priority
  comJanela.sort((a, b) => {
    const ta = parseTime(a.janelaInicio)!;
    const tb = parseTime(b.janelaInicio)!;
    if (ta !== tb) return ta - tb;
    return (a.prioridade ?? 99) - (b.prioridade ?? 99);
  });

  // For non-windowed: sort by priority first (1=highest → first), then nearest-neighbor within same priority group
  const prioGroups = new Map<number, typeof semJanela>();
  for (const p of semJanela) {
    const prio = p.prioridade && p.prioridade > 0 ? p.prioridade : 99;
    if (!prioGroups.has(prio)) prioGroups.set(prio, []);
    prioGroups.get(prio)!.push(p);
  }
  const sortedPrios = [...prioGroups.keys()].sort((a, b) => a - b);

  const order: number[] = [];
  let current = origem;

  // 1. First: high-priority non-windowed (prio 1, 2, ...) using nearest-neighbor within each group
  const nearestNeighborGroup = (
    group: typeof paradas,
    from: { lat: number; lng: number }
  ): { ids: number[]; last: { lat: number; lng: number } } => {
    const geocoded = group.filter(p => p.lat != null && p.lng != null);
    const nonGeo   = group.filter(p => p.lat == null || p.lng == null);
    const visited  = new Set<number>();
    const ids: number[] = [];
    let cur = from;
    while (visited.size < geocoded.length) {
      let best: (typeof geocoded)[0] | null = null;
      let bestDist = Infinity;
      for (const p of geocoded) {
        if (visited.has(p.id)) continue;
        const d = haversine(cur.lat, cur.lng, p.lat!, p.lng!);
        if (d < bestDist) { bestDist = d; best = p; }
      }
      if (!best) break;
      visited.add(best.id);
      ids.push(best.id);
      cur = { lat: best.lat!, lng: best.lng! };
    }
    for (const p of nonGeo) ids.push(p.id);
    return { ids, last: cur };
  };

  for (const prio of sortedPrios) {
    const group = prioGroups.get(prio)!;
    const result = nearestNeighborGroup(group, current);
    order.push(...result.ids);
    current = result.last;
  }

  // 2. Then: windowed paradas in time-window order (already sorted above)
  for (const p of comJanela) order.push(p.id);

  return order;
}

function haversine(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// ─── Helper: Build Google Maps Links ──────────────────────────────────────────
function buildGoogleMapsLinks(
  paradas: { endereco_completo?: string | null; lat?: number | null; lng?: number | null }[],
  origem?: string
): string[] {
  const base = "https://www.google.com/maps/dir/";
  const MAX_WP = 9; // 10 stops = origin + 9 waypoints
  const links: string[] = [];

  const chunks: typeof paradas[] = [];
  for (let i = 0; i < paradas.length; i += MAX_WP) {
    chunks.push(paradas.slice(i, i + MAX_WP));
  }

  for (const chunk of chunks) {
    const waypoints = chunk.map((p) => {
      if (p.lat && p.lng) return `${p.lat},${p.lng}`;
      return encodeURIComponent(p.endereco_completo ?? "");
    });
    const parts = origem ? [encodeURIComponent(origem), ...waypoints] : waypoints;
    links.push(base + parts.join("/"));
  }

  return links;
}

// ─── Background: Geocodificar + Otimizar (roda sem bloquear o request) ────────
async function runOtimizacaoBackground(
  id: number,
  paradas: any[],
  body: { origemLat?: number; origemLng?: number; origemEndereco?: string }
) {
  const job = otimizacaoJobs.get(id)!;

  try {
    // 1. Geocode paradas que ainda não foram geocodificadas
    for (const p of paradas) {
      if (!p.geocodificado && p.enderecoCompleto) {
        const geo = await geocodeAddress(p.enderecoCompleto);
        if (geo) {
          await db
            .update(schema.roteirizacaoParadas)
            .set({ lat: geo.lat, lng: geo.lng, geocodificado: true })
            .where(eq(schema.roteirizacaoParadas.id, p.id));
          p.lat = geo.lat;
          p.lng = geo.lng;
          p.geocodificado = true;
          job.geocoded++;
        }
        // Respeita rate limit do Nominatim: 1 req/segundo
        await new Promise((r) => setTimeout(r, 1100));
      }
    }

    // 2. Agrupar por rota e otimizar ordem
    const rotaIds = [...new Set(paradas.map((p) => p.rotaId))];
    const origem = body.origemLat && body.origemLng
      ? { lat: body.origemLat, lng: body.origemLng }
      : { lat: -23.5505, lng: -46.6333 };

    for (const rotaId of rotaIds) {
      const rotaParadas = paradas.filter((p) => p.rotaId === rotaId);
      const orderedIds = nearestNeighbor(
        rotaParadas.map((p) => ({
          id: p.id,
          lat: p.lat,
          lng: p.lng,
          prioridade:   (p as any).prioridade   ?? null,
          janelaInicio: (p as any).janelaInicio  ?? (p as any).janela_inicio ?? null,
          janelaFim:    (p as any).janelaFim     ?? (p as any).janela_fim    ?? null,
        })),
        origem
      );

      for (let i = 0; i < orderedIds.length; i++) {
        await db
          .update(schema.roteirizacaoParadas)
          .set({ ordem: i + 1 })
          .where(eq(schema.roteirizacaoParadas.id, orderedIds[i]));
      }

      // Calcular distância e tempo estimado
      let totalDist = 0;
      let prev = origem;
      for (const pid of orderedIds) {
        const p = rotaParadas.find((x) => x.id === pid);
        if (p?.lat && p?.lng) {
          totalDist += haversine(prev.lat, prev.lng, p.lat, p.lng);
          prev = { lat: p.lat, lng: p.lng };
        }
      }
      const tempoAtendimentoTotal = rotaParadas.reduce(
        (s, p) => s + ((p as any).tempoAtendimento ?? (p as any).tempo_atendimento ?? 15), 0
      );
      const tempoMin = Math.round((totalDist / 40) * 60 + tempoAtendimentoTotal);
      const horasExtras = Math.max(0, tempoMin / 60 - 8);

      const links = buildGoogleMapsLinks(
        orderedIds.map((pid) => rotaParadas.find((x) => x.id === pid)!).filter(Boolean),
        body.origemEndereco
      );

      await db
        .update(schema.roteirizacaoRotas)
        .set({
          totalParadas: rotaParadas.length,
          totalPeso: rotaParadas.reduce((s, p) => s + (p.peso ?? 0), 0),
          distanciaEstimadaKm: Math.round(totalDist * 10) / 10,
          tempoEstimadoMin: tempoMin,
          horasExtras: Math.round(horasExtras * 10) / 10,
          linkGoogleMaps: links.join("\n"),
        })
        .where(eq(schema.roteirizacaoRotas.id, rotaId));
    }

    // 3. Atualizar status da roteirização
    const updatedParadas = await db.select().from(schema.roteirizacaoParadas).where(eq(schema.roteirizacaoParadas.roteirizacaoId, id));
    await db
      .update(schema.roteirizacoes)
      .set({
        status: "otimizado",
        totalParadas: updatedParadas.length,
        totalPeso: updatedParadas.reduce((s, p) => s + (p.peso ?? 0), 0),
        updatedAt: new Date(),
      })
      .where(eq(schema.roteirizacoes.id, id));

    job.status = "done";
    job.geocoded = updatedParadas.filter(p => p.geocodificado).length;
    job.total = updatedParadas.length;
  } catch (err: any) {
    job.status = "error";
    job.error = String(err?.message ?? err);
  }

  // Limpa o job após 5 minutos
  setTimeout(() => otimizacaoJobs.delete(id), 5 * 60 * 1000);
}

// ─── Routes ───────────────────────────────────────────────────────────────────
export const roteirizacaoRoutes = new Hono()
  .use(requireAuth)

  // ── Veículos ─────────────────────────────────────────────────────────────
  .get("/veiculos", async (c) => {
    const session = c.get("session" as any) as any;
    const rows = await db
      .select()
      .from(schema.veiculosRoteirizacao)
      .orderBy(schema.veiculosRoteirizacao.nome);
    return c.json({ veiculos: rows });
  })

  .post("/veiculos", async (c) => {
    const body = await c.req.json();
    const [row] = await db
      .insert(schema.veiculosRoteirizacao)
      .values({ ...body, createdAt: new Date() })
      .returning();
    return c.json({ veiculo: row }, 201);
  })

  .put("/veiculos/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const body = await c.req.json();
    const [row] = await db
      .update(schema.veiculosRoteirizacao)
      .set(body)
      .where(eq(schema.veiculosRoteirizacao.id, id))
      .returning();
    return c.json({ veiculo: row });
  })

  .delete("/veiculos/:id", async (c) => {
    const id = Number(c.req.param("id"));
    await db.delete(schema.veiculosRoteirizacao).where(eq(schema.veiculosRoteirizacao.id, id));
    return c.json({ ok: true });
  })

  // ── NF-es de hoje (para importar paradas) ─────────────────────────────────
  .get("/nfes-hoje", async (c) => {
    try {
      // Início do dia em ms e em segundos (robustez para diferentes formatos)
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const todayMs  = today.getTime();
      const todaySec = Math.floor(todayMs / 1000);

      const campos = {
        id:                  schema.nfes.id,
        numero:              schema.nfes.numero,
        serie:               schema.nfes.serie,
        chaveAcesso:         schema.nfes.chaveAcesso,
        destinatarioNome:    schema.nfes.destinatarioNome,
        destinatarioCnpj:    schema.nfes.destinatarioCnpj,
        destinatarioEndereco:schema.nfes.destinatarioEndereco,
        destinatarioCep:     schema.nfes.destinatarioCep,
        destinatarioMunicipio: schema.nfes.destinatarioMunicipio,
        destinatarioUf:      schema.nfes.destinatarioUf,
        emitenteNome:        schema.nfes.emitenteNome,
        valorTotal:          schema.nfes.valorTotal,
        dataEmissao:         schema.nfes.dataEmissao,
        createdAt:           schema.nfes.createdAt,
        depositanteId:       schema.nfes.depositanteId,
      };

      // O campo created_at é armazenado em SEGUNDOS pelo libsql/better-auth
      // Portanto comparamos com todaySec (não todayMs)
      let rows = await db
        .select(campos)
        .from(schema.nfes)
        .where(sql`(
          (${schema.nfes.createdAt} IS NOT NULL AND ${schema.nfes.createdAt} >= ${todaySec})
          OR
          (${schema.nfes.createdAt} IS NULL AND ${schema.nfes.dataEmissao} IS NOT NULL
            AND ${schema.nfes.dataEmissao} >= ${todaySec})
        )`)
        .orderBy(desc(schema.nfes.createdAt))
        .limit(500);

      return c.json({ nfes: rows });
    } catch (err: any) {
      console.error("[nfes-hoje] Erro ao buscar:", err?.message ?? err);
      return c.json({ error: "Erro interno ao buscar NF-es", detail: err?.message ?? String(err) }, 500);
    }
  })

  // ── NF-e obs (infCpl from XML) ─────────────────────────────────────────────
  .get("/nfes/:id/obs", async (c) => {
    const id = Number(c.req.param("id"));
    const [row] = await db
      .select({ xmlContent: schema.nfes.xmlContent })
      .from(schema.nfes)
      .where(eq(schema.nfes.id, id));
    if (!row) return c.json({ obs: "" });

    // parse infCpl from XML
    const match = row.xmlContent?.match(/<infCpl>([\s\S]*?)<\/infCpl>/);
    const obs = match ? match[1].trim() : "";
    return c.json({ obs });
  })

  // ── Roteirizações ──────────────────────────────────────────────────────────
  .get("/", async (c) => {
    const rows = await db
      .select()
      .from(schema.roteirizacoes)
      .orderBy(desc(schema.roteirizacoes.createdAt))
      .limit(100);
    return c.json({ roteirizacoes: rows });
  })

  .post("/", async (c) => {
    const body = await c.req.json();
    const session = c.get("session" as any) as any;
    const userId = session?.user?.id ?? "system";
    const now = new Date();
    const [row] = await db
      .insert(schema.roteirizacoes)
      .values({ ...body, userId, createdAt: now, updatedAt: now })
      .returning();
    return c.json({ roteirizacao: row }, 201);
  })

  // ─── Exportar NF-es separadas para planilha de Roteirização ────────────────
  // GET /api/roteirizacao/exportar-roteirizacao?data=YYYY-MM-DD
  // Busca NF-es importadas na data informada que tiveram separação (qualquer status)
  // e gera planilha XLSX com as 32 colunas definidas para roteirização
  .get("/exportar-roteirizacao", requireAuth, async (c) => {
    try {
      const dataParam = c.req.query("data") ?? new Date().toISOString().slice(0, 10);

      // Busca NF-es importadas na data — select * para evitar problemas com campos
      const todasNfes = await db
        .select()
        .from(schema.nfes)
        .orderBy(schema.nfes.id);

      // Filtra por data no lado JS (mais seguro dado o tipo timestamp)
      const nfesDoDia = todasNfes.filter((n) => {
        const raw = n.createdAt;
        if (!raw) return false;
        let ts: number;
        if (raw instanceof Date) {
          ts = raw.getTime();
        } else if (typeof raw === "number") {
          ts = raw < 1e12 ? raw * 1000 : raw;
        } else {
          ts = new Date(raw as string).getTime();
        }
        // Compara em horário local Brasil (UTC-3): aceita intervalo generoso ±1 dia
        // para cobrir importações em qualquer fuso
        const dataLocal = new Date(ts).toISOString().slice(0, 10);
        return dataLocal === dataParam;
      });

      if (nfesDoDia.length === 0) {
        return c.json({ ok: false, message: `Nenhuma NF-e importada encontrada para a data ${dataParam}` }, 404);
      }

      // IDs das NF-es do dia (garante inteiros válidos)
      const nfeIds = nfesDoDia.map(n => n.id).filter(id => Number.isFinite(id) && id > 0);

      // Busca separações associadas às NF-es do dia (qualquer status) via cliente libSQL direto
      const separacoesNfes: { nfeId: number | null; id: number; status: string; nfeNumero: string | null; nfeSerie: string | null; depositanteId: number }[] = [];
      if (nfeIds.length > 0) {
        const idsStr = nfeIds.join(",");
        const client = (db as any).$client;
        const sepResult = await client.execute(`SELECT id, depositante_id, nfe_id, status, nfe_numero, nfe_serie FROM separacoes WHERE nfe_id IN (${idsStr})`);
        for (const row of sepResult.rows ?? []) {
          separacoesNfes.push({
            id: Number(row[0]),
            depositanteId: Number(row[1]),
            nfeId: row[2] != null ? Number(row[2]) : null,
            status: (row[3] as string) ?? "",
            nfeNumero: (row[4] as string) ?? null,
            nfeSerie: (row[5] as string) ?? null,
          });
        }
      }

      // Cria mapa nfeId → separação
      const sepMap = new Map<number, typeof separacoesNfes[0]>();
      for (const sep of separacoesNfes) {
        if (sep.nfeId) sepMap.set(sep.nfeId, sep);
      }

      // Filtra somente NF-es que têm separação associada
      const nfesComSeparacao = nfesDoDia.filter(n => sepMap.has(n.id));

      if (nfesComSeparacao.length === 0) {
        return c.json({ ok: false, message: `Existem ${nfesDoDia.length} NF-e(s) na data ${dataParam}, mas nenhuma possui separação registrada.` }, 404);
      }

      // Busca depositantes para obter nome
      const todosDepositantes = await db
        .select({ id: schema.depositantes.id, nome: schema.depositantes.razaoSocial, cnpj: schema.depositantes.cnpj })
        .from(schema.depositantes);
      const depMap = new Map(todosDepositantes.map(d => [d.id, d]));

      // Busca paradas da roteirização associadas às NF-es (cliente libSQL direto)
      const paradaMap = new Map<number, any>();
      if (nfeIds.length > 0) {
        const idsStr = nfeIds.join(",");
        const client = (db as any).$client;
        const pResult = await client.execute(
          `SELECT id, rota_id, roteirizacao_id, nfe_id, ordem, nome, cnpj_cpf, logradouro, numero, complemento, bairro, cidade, uf, cep, pais, endereco_completo, lat, lng, latitude, longitude, geocodificado, regiao, peso, volume, volume_m3, valor_rs, tempo_atendimento, janela_inicio, janela_fim, janela2_inicio, janela2_fim, janela3_inicio, janela3_fim, veiculos_proibidos, veiculos_permitidos, caracteristicas, transportador, depositante, email, numero_pedido, info_adicional1, info_adicional2, status, observacao, nfe_numero FROM roteirizacao_paradas WHERE nfe_id IN (${idsStr})`
        );
        for (const row of pResult.rows ?? []) {
          const nfeId = row[3] as number | null;
          if (nfeId && !paradaMap.has(nfeId)) {
            paradaMap.set(nfeId, {
              id: row[0], rotaId: row[1], roteirizacaoId: row[2], nfeId: row[3],
              ordem: row[4], nome: row[5], cnpjCpf: row[6],
              logradouro: row[7], numero: row[8], complemento: row[9], bairro: row[10],
              cidade: row[11], uf: row[12], cep: row[13], pais: row[14],
              enderecoCompleto: row[15], lat: row[16], lng: row[17], latitude: row[18],
              longitude: row[19], geocodificado: row[20], regiao: row[21],
              peso: row[22], volume: row[23], volumeM3: row[24], valorRs: row[25],
              tempoAtendimento: row[26], janelaInicio: row[27], janelaFim: row[28],
              janela2Inicio: row[29], janela2Fim: row[30], janela3Inicio: row[31],
              janela3Fim: row[32], veiculosProibidos: row[33], veiculosPermitidos: row[34],
              caracteristicas: row[35], transportador: row[36], depositante: row[37],
              email: row[38], numeroPedido: row[39], infoAdicional1: row[40],
              infoAdicional2: row[41], status: row[42], observacao: row[43], nfeNumero: row[44],
            });
          }
        }
      }

      // ─── Helpers: parsear endereço ────────────────────────────────────────
      // Campo destinatarioEndereco = "Logradouro, Numero, Bairro"
      function parseEndereco(endereco: string | null | undefined): { rua: string; numero: string; bairro: string } {
        if (!endereco) return { rua: "", numero: "", bairro: "" };
        const parts = endereco.split(",").map(p => p.trim());
        return { rua: parts[0] ?? "", numero: parts[1] ?? "", bairro: parts[2] ?? "" };
      }

      function formatCep(cep: string | null | undefined): string {
        if (!cep) return "";
        const digits = cep.replace(/\D/g, "");
        if (digits.length === 8) return `${digits.slice(0, 5)}-${digits.slice(5)}`;
        return cep;
      }

      // ─── Monta linhas da planilha ─────────────────────────────────────────
      const HEADERS = [
        "Transportador",
        "Nome do Cliente",
        "Rua",
        "Bairro",
        "Número",
        "Complemento",
        "Município",
        "Estado",
        "CEP",
        "País",
        "Número NF",
        "Número Pedido",
        "Peso (kg)",
        "Volume (m³)",
        "Valor (R$)",
        "Tempo de atendimento no cliente (min.)",
        "Início do intervalo permitido",
        "Fim do intervalo permitido",
        "Início do intervalo permitido 2",
        "Fim do intervalo permitido 2",
        "Início do intervalo permitido 3",
        "Fim do intervalo permitido 3",
        "Veículos Proibidos",
        "Veículos Permitidos",
        "Características",
        "E-mail",
        "Depositante",
        "Observações",
        "Informação Adicional 1",
        "Informação Adicional 2",
        "Latitude",
        "Longitude",
        "Região",
      ];

      const rows: (string | number | null)[][] = [HEADERS];

      for (const nfe of nfesComSeparacao) {
        const sep = sepMap.get(nfe.id);
        const dep = depMap.get(nfe.depositanteId);
        const parada = paradaMap.get(nfe.id);
        const { rua, numero, bairro } = parseEndereco(nfe.destinatarioEndereco);

        // Número NF: usa o campo numero da NF-e
        const numeroNf = nfe.numero ?? sep?.nfeNumero ?? "";

        // Peso/Volume/Valor: usa parada se disponível, senão vazio
        const peso    = parada?.peso    ?? null;
        const volume  = parada?.volumeM3 ?? parada?.volume ?? null;
        const valor   = nfe.valorTotal != null ? Number(nfe.valorTotal) : (parada?.valorRs ?? null);

        rows.push([
          parada?.transportador ?? nfe.transportadoraNome ?? "",          // Transportador
          nfe.destinatarioNome ?? "",                                       // Nome do Cliente
          parada?.logradouro ?? rua,                                        // Rua
          parada?.bairro ?? bairro,                                         // Bairro
          parada?.numero ?? numero,                                          // Número
          parada?.complemento ?? "",                                         // Complemento
          parada?.cidade ?? nfe.destinatarioMunicipio ?? "",                 // Município
          parada?.uf ?? nfe.destinatarioUf ?? "",                            // Estado
          formatCep(parada?.cep ?? nfe.destinatarioCep),                    // CEP
          parada?.pais ?? "Brasil",                                          // País
          numeroNf,                                                           // Número NF
          parada?.numeroPedido ?? "",                                         // Número Pedido
          peso,                                                               // Peso (kg)
          volume,                                                             // Volume (m³)
          valor,                                                              // Valor (R$)
          parada?.tempoAtendimento ?? "",                                     // Tempo de atendimento
          parada?.janelaInicio ?? "",                                         // Início intervalo 1
          parada?.janelaFim ?? "",                                            // Fim intervalo 1
          parada?.janela2Inicio ?? "",                                        // Início intervalo 2
          parada?.janela2Fim ?? "",                                           // Fim intervalo 2
          parada?.janela3Inicio ?? "",                                        // Início intervalo 3
          parada?.janela3Fim ?? "",                                           // Fim intervalo 3
          parada?.veiculosProibidos ?? "",                                    // Veículos Proibidos
          parada?.veiculosPermitidos ?? "",                                   // Veículos Permitidos
          parada?.caracteristicas ?? "",                                      // Características
          parada?.email ?? "",                                                // E-mail
          dep?.nome ?? parada?.depositante ?? "",                             // Depositante
          parada?.observacao ?? "",                                           // Observações
          parada?.infoAdicional1 ?? "",                                       // Informação Adicional 1
          parada?.infoAdicional2 ?? "",                                       // Informação Adicional 2
          parada?.lat ?? parada?.latitude ?? null,                            // Latitude
          parada?.lng ?? parada?.longitude ?? null,                           // Longitude
          parada?.regiao ?? "",                                               // Região
        ]);
      }

      // ─── Gera workbook XLSX ───────────────────────────────────────────────
      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.aoa_to_sheet(rows);

      // Estilo básico: largura de colunas
      ws["!cols"] = HEADERS.map((h, i) => {
        const longCols = [16, 17, 18, 19, 20, 21]; // janelas
        if (longCols.includes(i)) return { wch: 30 };
        if (i === 1) return { wch: 35 }; // Nome do Cliente
        if (i === 2) return { wch: 30 }; // Rua
        return { wch: 20 };
      });

      XLSX.utils.book_append_sheet(wb, ws, "Roteirizacao");

      const xlsxBuffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
      const nomeArquivo = `roteirizacao_${dataParam.replace(/-/g, "")}.xlsx`;

      return new Response(xlsxBuffer, {
        status: 200,
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="${nomeArquivo}"`,
          "X-Total-Nfes": String(nfesComSeparacao.length),
        },
      });
    } catch (err: any) {
      console.error("[exportar-roteirizacao]", err);
      return c.json({ ok: false, message: err?.message ?? "Erro interno" }, 500);
    }
  })

  .get("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const [roteirizacao] = await db
      .select()
      .from(schema.roteirizacoes)
      .where(eq(schema.roteirizacoes.id, id));
    if (!roteirizacao) return c.json({ error: "Not found" }, 404);

    const rotas = await db
      .select()
      .from(schema.roteirizacaoRotas)
      .where(eq(schema.roteirizacaoRotas.roteirizacaoId, id))
      .orderBy(schema.roteirizacaoRotas.id);

    const paradas = await db
      .select()
      .from(schema.roteirizacaoParadas)
      .where(eq(schema.roteirizacaoParadas.roteirizacaoId, id))
      .orderBy(schema.roteirizacaoParadas.ordem);

    return c.json({ roteirizacao, rotas, paradas });
  })

  .delete("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    await db.delete(schema.roteirizacaoParadas).where(eq(schema.roteirizacaoParadas.roteirizacaoId, id));
    await db.delete(schema.roteirizacaoRotas).where(eq(schema.roteirizacaoRotas.roteirizacaoId, id));
    await db.delete(schema.roteirizacoes).where(eq(schema.roteirizacoes.id, id));
    return c.json({ ok: true });
  })

  // ── Rotas ──────────────────────────────────────────────────────────────────
  .post("/:id/rotas", async (c) => {
    const roteirizacaoId = Number(c.req.param("id"));
    const body = await c.req.json();
    const [rota] = await db
      .insert(schema.roteirizacaoRotas)
      .values({ ...body, roteirizacaoId, createdAt: new Date() })
      .returning();
    return c.json({ rota }, 201);
  })

  .delete("/rotas/:rotaId", async (c) => {
    const rotaId = Number(c.req.param("rotaId"));
    await db.delete(schema.roteirizacaoParadas).where(eq(schema.roteirizacaoParadas.rotaId, rotaId));
    await db.delete(schema.roteirizacaoRotas).where(eq(schema.roteirizacaoRotas.id, rotaId));
    return c.json({ ok: true });
  })

  // ── Paradas ────────────────────────────────────────────────────────────────
  .post("/:id/paradas", async (c) => {
    const roteirizacaoId = Number(c.req.param("id"));
    const body = await c.req.json();
    // body can be array or single
    const items = Array.isArray(body) ? body : [body];
    const rows = await db
      .insert(schema.roteirizacaoParadas)
      .values(items.map((p: any) => ({ ...p, roteirizacaoId, createdAt: new Date() })))
      .returning();
    return c.json({ paradas: rows }, 201);
  })

  .delete("/paradas/:paradaId", async (c) => {
    const paradaId = Number(c.req.param("paradaId"));
    await db.delete(schema.roteirizacaoParadas).where(eq(schema.roteirizacaoParadas.id, paradaId));
    return c.json({ ok: true });
  })

  // ── Status da otimização em background ────────────────────────────────────
  .get("/:id/status-otimizacao", async (c) => {
    const id = Number(c.req.param("id"));
    const job = otimizacaoJobs.get(id);
    if (!job) {
      // Não tem job rodando — retornar contagem atual do banco
      const paradas = await db.select().from(schema.roteirizacaoParadas).where(eq(schema.roteirizacaoParadas.roteirizacaoId, id));
      const geocoded = paradas.filter(p => p.geocodificado).length;
      return c.json({ status: "idle", geocoded, total: paradas.length });
    }
    return c.json(job);
  })

  // ── Geocodificar + Otimizar (assíncrono — retorna imediatamente) ───────────
  .post("/:id/otimizar", async (c) => {
    const id = Number(c.req.param("id"));
    const body = (await c.req.json().catch(() => ({}))) as {
      origemLat?: number;
      origemLng?: number;
      origemEndereco?: string;
    };

    // Se já tem job rodando, retorna status atual
    const existingJob = otimizacaoJobs.get(id);
    if (existingJob?.status === "running") {
      return c.json({ status: "already_running", ...existingJob });
    }

    // Busca paradas ANTES de retornar, para saber o total
    const paradasInit = await db
      .select()
      .from(schema.roteirizacaoParadas)
      .where(eq(schema.roteirizacaoParadas.roteirizacaoId, id));

    const naoGeocodificadas = paradasInit.filter(p => !p.geocodificado && p.enderecoCompleto);
    const jaGeocodificadas = paradasInit.filter(p => p.geocodificado).length;

    // Inicia job em background (sem await)
    otimizacaoJobs.set(id, { status: "running", geocoded: jaGeocodificadas, total: paradasInit.length });

    // Roda em background sem bloquear o response
    runOtimizacaoBackground(id, paradasInit, body).catch(() => {
      const job = otimizacaoJobs.get(id);
      if (job) job.status = "error";
    });

    return c.json({ status: "started", geocoded: jaGeocodificadas, total: paradasInit.length });
  })

  // ── Gerar links Google Maps ────────────────────────────────────────────────
  .post("/:id/gerar-links", async (c) => {
    const id = Number(c.req.param("id"));
    const body = (await c.req.json().catch(() => ({}))) as { origemEndereco?: string };
    const rotas = await db.select().from(schema.roteirizacaoRotas).where(eq(schema.roteirizacaoRotas.roteirizacaoId, id));

    for (const rota of rotas) {
      const paradas = await db
        .select()
        .from(schema.roteirizacaoParadas)
        .where(eq(schema.roteirizacaoParadas.rotaId, rota.id))
        .orderBy(schema.roteirizacaoParadas.ordem);
      const links = buildGoogleMapsLinks(paradas, body.origemEndereco);
      await db
        .update(schema.roteirizacaoRotas)
        .set({ linkGoogleMaps: links.join("\n") })
        .where(eq(schema.roteirizacaoRotas.id, rota.id));
    }

    return c.json({ ok: true });
  });
