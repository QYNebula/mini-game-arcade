import { roles } from "../../games/renmin/online/catalog.js";

const originalCorruptionSources = new Set(["群众调查", "告密者"]);
export const expiredEvidenceRule = "目标离场后，证据不能用于拘捕。持牌人仍可在技能允许的窗口移交，裁判照常结算站队。";
const side = (seat) => roles[seat?.role]?.faction;
const isSeat = (id) => Number.isInteger(id) && id >= 1 && id <= 9;

function evidenceTotals(cards, receivedOn) {
  const totals = new Map();
  for (const card of cards) {
    const entry = totals.get(card.target) ?? { target: card.target, total: 0, added: 0, sources: new Map() };
    entry.total++;
    if (receivedOn !== undefined && card.receivedDay === receivedOn) entry.added++;
    if (card.source) entry.sources.set(card.source, (entry.sources.get(card.source) ?? 0) + 1);
    totals.set(card.target, entry);
  }
  return [...totals.values()].map(({ sources, ...count }) => ({
    ...count, sources: [...sources].map(([source, number]) => ({ source, count: number })),
  }));
}

export function morningEvidence(game, holder) {
  return evidenceTotals(game.evidence.filter((card) => card.holder === holder), game.day - 1)
    .filter(({ added }) => added > 0);
}

function peerInTeamChannel(view, channel) {
  const faction = side(view.self);
  if (!view.self.alive || !["audit", "corrupt"].includes(faction)) return null;
  if (channel === faction) return 0;
  const pair = /^dm:([1-9]):([1-9])$/.exec(channel ?? "")?.slice(1).map(Number);
  if (!pair || pair[0] >= pair[1] || !pair.includes(view.self.id)) return null;
  const peer = pair.find((id) => id !== view.self.id);
  const seat = view.seats.find(({ id }) => id === peer);
  return side(seat) === faction ? peer : null;
}

const numbers = { 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10, 单证: 1, 双证: 2 };
const quantity = "(?:([0-9]{1,2}|[一二两三四五六七八九十])张|(单证|双证))";
const holder = "我|[1-9]号|侯亮平|陆亦可|沙瑞金|沙书记|省委书记|反贪局长|局长|侦查处长";
const declaration = new RegExp("(" + holder + ")(?:手(?:上|里|中)|这边)?(目前|现在|昨晚|刚刚|刚|一共)?只?" +
  "(还有|持有|持|有|掌握|拿到|收到)" +
  quantity + "?(?:(群众调查|告密者)(?:的|给的|得来的)?)?(?:指向|针对|对)?([1-9])号(?:的)?" +
  "(?:(群众调查|告密者)的?)?(【证据】|证据|牌)?", "g");
const sourceAttribution = /(?:来源(?:是|于)?|来自|源于|这张(?:牌|证据)?是|牌是|证据是)(群众调查|告密者)|(?:是|由)(群众调查|告密者)(?:给|移交|查|发|得)|(?:群众调查|告密者)(?:给|移交|得|查|发)来?的/;
const uncertain = /如果|假如|假设|万一|要是|除非|可能|也许|或许|估计|怀疑|似乎|是否|能否|是不是|有无|据说|听说|怎么办|怎么会|不确定|只要/;

function clauses(text) {
  return text.normalize("NFKC").replace(/「[^」]*」|“[^”]*”|"[^"]*"/g, "").replace(/[ \t]/g, "")
    .match(/[^。！？!?；;\n]+[。！？!?；;]?/g) ?? [];
}

function declarations(text) {
  return [...text.matchAll(declaration)].flatMap(([, who, when, verb, number, evidenceWord, prefixSource, target, suffixSource, noun]) => {
    if (!noun && !evidenceWord) return [];
    return [{ who, target: Number(target), count: number ? numbers[number] ?? Number(number) : numbers[evidenceWord],
      total: when !== "昨晚" && verb !== "拿到" && verb !== "收到", source: prefixSource ?? suffixSource }];
  });
}

function reportedSource(text) {
  if (!sourceAttribution.test(text)) return undefined;
  const sources = [...new Set(text.match(/群众调查|告密者/g))];
  return sources.length === 1 ? sources[0] : undefined;
}

function teammateReports(view, threads) {
  const rows = [];
  for (const [channel, messages] of Object.entries(threads)) {
    const peer = peerInTeamChannel(view, channel);
    if (peer === null || side(view.self) !== "audit") continue;
    rows.push(...messages.filter(({ actor, channel: declaredChannel }) => actor !== view.self.id &&
      (declaredChannel === undefined || declaredChannel === channel) && (peer ? actor === peer :
        side(view.seats.find(({ id }) => id === actor)) === "audit")).map((row) => ({ ...row, channel })));
  }
  rows.sort((a, b) => (a.sent ?? 0) - (b.sent ?? 0) || (a.id ?? 0) - (b.id ?? 0));
  const claims = new Map();
  const recent = new Map();
  for (const row of rows) {
    if (typeof row.text !== "string") continue;
    const reporter = row.channel + "/" + row.actor;
    for (const clause of clauses(row.text)) {
      if (uncertain.test(clause) || /[?？]$/.test(clause)) continue;
      const stated = declarations(clause).filter(({ who }) => who.startsWith("我"));
      const attributed = reportedSource(clause);
      for (const entry of stated) {
        const key = row.actor + "/" + entry.target;
        const previous = claims.get(key);
        const source = entry.source ?? (stated.length === 1 ? attributed : undefined);
        const total = entry.total && entry.count !== undefined;
        claims.set(key, { basis: "player_report", holder: row.actor, target: entry.target,
          count: total ? entry.count : Math.max(entry.count ?? 1, previous?.count ?? 1),
          countExact: total || previous?.countExact === true && (!entry.count || entry.count <= previous.count),
          sources: source ? [{ source }] : previous?.sources ?? [], channel: row.channel, messageId: row.id, day: row.day });
      }
      const targets = [...new Set(stated.map(({ target }) => target))];
      if (targets.length) recent.set(reporter, { targets, day: row.day });
      if (!stated.length && attributed && /(?:这张|证据|牌)/.test(clause)) {
        const mentioned = [...new Set([...clause.matchAll(/([1-9])号/g)].map((match) => Number(match[1])))];
        const recentReport = recent.get(reporter);
        const candidates = mentioned.length ? mentioned : recentReport?.day === row.day ? recentReport.targets : [];
        const claim = candidates.length === 1 && claims.get(row.actor + "/" + candidates[0]);
        if (claim) {
          claim.sources = [{ source: attributed }];
          claim.sourceMessageId = row.id;
          claim.sourceChannel = row.channel;
        }
      }
    }
  }
  return claims;
}

export function buildSeatFacts(view, { threads = {}, reports = [], choices = [], remembered = [] } = {}) {
  const claims = teammateReports(view, threads);
  if (peerInTeamChannel(view, "audit") === 0) {
    for (const entry of remembered) {
      const key = entry.holder + "/" + entry.target;
      if (peerInTeamChannel(view, entry.channel) !== null && !claims.has(key) &&
          side(view.seats.find(({ id }) => id === entry.holder)) === "audit") claims.set(key, entry);
    }
    for (const report of reports) {
      if (report.channel !== "audit" || report.day > view.day ||
          side(view.seats.find(({ id }) => id === report.actor)) !== "audit" || !Array.isArray(report.evidence)) continue;
      for (const { target, total, added, sources } of report.evidence) {
        const key = report.actor + "/" + target;
        const prior = claims.get(key);
        if (!isSeat(target) || !Number.isInteger(total) || total < 1 || prior?.basis === "confirmed_report" &&
            (prior.day > report.day || prior.day === report.day && prior.messageId > report.id)) continue;
        claims.set(key, { basis: "confirmed_report", holder: report.actor, target, count: total, added,
          sources: Array.isArray(sources) ? sources : [], channel: "audit", messageId: report.id, day: report.day });
      }
    }
  }
  for (const { target, total, sources } of evidenceTotals(view.cards ?? [])) {
    claims.set(view.self.id + "/" + target, { basis: "own", holder: view.self.id, target, count: total, sources });
  }
  const evidence = [...claims.values()];
  const known = new Map();
  const trust = { player_report: 0, confirmed_report: 1, own: 2 };
  for (const entry of evidence) {
    const original = entry.sources.find(({ source }) => originalCorruptionSources.has(source));
    if (!original || trust[known.get(entry.target)?.basis] >= trust[entry.basis]) continue;
    known.set(entry.target, { target: entry.target, basis: entry.basis, holder: entry.holder, source: original.source });
  }
  const informants = new Set((view.inbox ?? []).filter(({ informant }) => isSeat(informant)).map(({ informant }) => informant));
  const identities = view.seats.map((seat) => {
    if (seat.role) return { seat: seat.id, role: seat.role, basis: seat.id === view.self.id ? "own" : seat.revealed ? "public" : "teammate" };
    if (informants.has(seat.id)) return { seat: seat.id, role: "executive", basis: "private_notice" };
    return { seat: seat.id, basis: "unknown" };
  });
  return { evidence, openingCorrupt: [...known.values()],
    identities, expiredEvidenceTargets: [...new Set(evidence.map(({ target }) => target))].filter((target) =>
      view.seats.find(({ id }) => id === target)?.status !== "active"),
    personalNotices: (view.inbox ?? []).slice(-16), submittedChoices: choices.slice(-12), auditOutcomes: view.auditHistory ?? [],
    latestNight: view.nightResults?.findLast(({ day }) => day === view.day - 1) ?? null };
}

function countConflict(context, facts, clause) {
  for (const { who, target, count, total } of declarations(clause)) {
    if (!total || count === undefined) continue;
    const role = { 侯亮平: "director", 反贪局长: "director", 局长: "director", 陆亦可: "investigator", 侦查处长: "investigator",
      沙瑞金: "secretary", 沙书记: "secretary", 省委书记: "secretary" }[who];
    const owner = who.startsWith("我") ? context.view.self.id : who.endsWith("号") && /^\d/.test(who) ? Number(who[0]) :
      context.view.seats.find((seat) => seat.role === role)?.id;
    const known = facts.evidence.find((entry) => entry.holder === owner && entry.target === target && entry.basis !== "player_report");
    if (known && count !== known.count) {
      return owner + "号已核实持有" + known.count + "张针对" + target + "号的证据。请按这个总数分析。";
    }
    if (!known && owner === context.view.self.id && count > 0) return "你的判定区没有针对" + target + "号的证据。";
  }
  return null;
}

const nightActionNames = { frame: "栽赃", remove: "除掉", escape: "出逃", hold: "跳过" };

function nightConflict(latest, clause) {
  if (!latest) return null;
  const claimed = /^(?:我(?:昨晚|昨夜)|(?:昨晚|昨夜)(?:我)?)(已(?:经)?|确实|成功)?(?:对|把)?([1-9]号)?(栽赃|除掉|出逃|处理|动手)(了)?([1-9]号)?/.exec(clause);
  if (!claimed || !claimed[1] && !claimed[4]) return null;
  const verb = claimed[3];
  const target = Number((claimed[2] ?? claimed[5])?.[0]) || undefined;
  const wrongKind = verb === "处理" || verb === "动手" ? latest.kind === "escape" : verb !== nightActionNames[latest.kind];
  if (latest.status === "skipped" || latest.kind === "hold") return "裁判记录你昨晚的常规行动按跳过结算。";
  if (wrongKind || target && target !== latest.target || claimed[1] === "成功" && latest.status !== "applied") {
    const label = nightActionNames[latest.kind];
    if (!label) return null;
    const result = { applied: "已生效", blocked: "受阻", failed: "失败" }[latest.status];
    return "裁判记录你昨晚的行动是" + label + (latest.target ? latest.target + "号" : "") + "，结果为" + result + "。";
  }
  return null;
}

export function factConflict(context, text) {
  if (typeof text !== "string") return null;
  const team = peerInTeamChannel(context.view, context.channel) !== null;
  const facts = context.knownFacts ?? context.facts ?? buildSeatFacts(context.view, { threads: context.threads, choices: context.memory?.choices });
  for (const sentence of clauses(text)) {
    if (/[?？]$/.test(sentence)) continue;
    for (const clause of sentence.split(/[，,]/)) {
      if (/出逃|离场|失效/.test(sentence) &&
          /(?:不能|不可|无法|不允许|不存在|不会)[^、]{0,17}(?:移交|收证|推送.{0,8}证据)|移交.{0,12}(?:无法执行|不成立)/.test(clause)) {
        return expiredEvidenceRule;
      }
      if (uncertain.test(clause)) continue;
      if (/群众调查(?:的证据|来源)?(?:仅|只)(?:能)?(?:证明|证实|确认).{0,13}持(?:有)?【违法】/.test(clause)) {
        return "群众调查只抽取仍在场的开局腐败成员。若牌的来源已经确认，就能判断目标属于开局腐败方。";
      }
      if (/情报(?:可以|就能|能|会|足以)?(?:直接)?(?:确认|查明|坐实|判定)(?:[1-9]号|其|对方|目标)?的?(?:真实身份|具体职务|所属阵营|站队)/.test(clause)) {
        const basis = context.view.intelBasis === "behavior" ? "是否实际实施违法行为" : "结束时是否持有【违法】";
        return "情报只返回上一夜" + basis + "。职务和站队仍需靠其他线索推断。";
      }
      const conflict = team && (countConflict(context, facts, clause) ?? nightConflict(facts.latestNight, clause));
      if (conflict) return conflict;
    }
  }
  return null;
}

export function disclosesTeamEvidence(context, text) {
  if (peerInTeamChannel(context.view, context.channel) !== null) return false;
  for (const row of context.knownFacts?.evidence ?? []) {
    if (row.holder === context.view.self.id || !["confirmed_report", "player_report"].includes(row.basis)) continue;
    const holder = context.view.seats.find(({ id }) => id === row.holder);
    const title = roles[holder?.role]?.name;
    const name = roles[holder?.role]?.character;
    for (const sentence of clauses(text)) {
      const named = sentence.includes(row.holder + "号") || title && sentence.includes(title) || name && sentence.includes(name);
      const subject = sentence.includes(row.target + "号") || /移交|那张|这张/.test(sentence);
      const receipt = /(?:持有|有|拿到|收到|拿走|收走|获得|移交给|交到).{0,18}(?:证据|牌)|(?:证据|牌).{0,10}(?:在|给|被|由|到了)/;
      if (named && subject && receipt.test(sentence.replace(/证据吗|牌吗/, ""))) return true;
    }
  }
  return false;
}
