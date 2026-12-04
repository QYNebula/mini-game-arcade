import { auditMembers, auditTargetAllowed, dayActions, intelTargets, nightActions, roles, skillActions } from "../../games/renmin/online/catalog.js";
import { morningEvidence } from "./facts.js";

export const roleProfiles = {
  director: {
    strategy: "把争论变成可执行方案，先问持证人和阻断风险；有新证据就重审草案。突袭优先留给高可信目标。",
    publicApproach: "把争论拉回一件可以核实的事，承接别人有用的线索，给出下一步。",
  },
  investigator: {
    strategy: "核对证据的来源、持有人和时间。监听优先选当夜可能行动的人。掌握有用的牌就向队友简洁报告。",
    publicApproach: "顺着对方的推导找关键一环，认可成立的部分，再说还需要核实什么。",
  },
  secretary: {
    strategy: "看全局和时机。为次日有足够证据却可能受阻的拘捕留好破晓，帮助队友在两个方案间取舍。",
    publicApproach: "先稳住争论，归纳双方共同认可的事实，提出一个大家能接受的核实顺序。",
  },
  political: {
    strategy: "优先维持队友的出逃路线。指示留给对方即将完成关键拘捕的前一夜，避免为无关目标消费资源。",
    publicApproach: "以重程序、肯配合的姿态接话，接受合理的信任或检验，把武断的身份判断拉回可核实的事实。",
  },
  chair: {
    strategy: "用钱服务累计出逃胜利。比较继续攒钱、免费行动和立即出逃，队友的金额只按已经报出的线索算。",
    publicApproach: "主动找能合作的一点，比较两个具体方案的得失，维持理性合作者的形象。",
  },
  police: {
    strategy: "权衡营救队友是否值得亮牌，兼顾自身和队友可带走的资金。利用自己的出逃条件给全队留后路。",
    publicApproach: "表现得愿意配合核实。受信任时给一个具体合作承诺，受质疑时回应核心依据并保持克制。",
  },
  judge: {
    strategy: "先判断哪方更能兑现合作。安置前考虑对方的可信度、保护对局势的影响，以及自己的胜负归属。",
    publicApproach: "留一手，先问对方能拿出什么可核实的条件；合作有依据时明确表示愿意推进。",
  },
  worker: {
    strategy: "比较群众调查得牌和围堵带来的站队后果。查到线索后考虑自己能否活到移交，留意哪方接得住。",
    publicApproach: "把怀疑讲成具体的人和事。愿意合作时直说，追问可以马上核实的细节。",
  },
  executive: {
    strategy: "保护自己的证据和安全，结合可见局面决定何时移交或销毁。寻求合作时先判断对方有没有帮助自己的能力。",
    publicApproach: "对可行的合作给出有条件的回应。具体筹码先留在适合的交流场合，争取下一步可以落实的支持。",
  },
};

export function bindRoleAgents(game, seats) {
  return Object.fromEntries(game.players.filter(({ id }) => seats[id - 1]?.kind === "computer")
    .map(({ role, id }) => [role, id]));
}

export function agentMemory(match, seat, create = false) {
  const role = match.game.players[seat - 1].role;
  const memory = match.minds?.[role] ?? match.minds?.[seat];
  return create ? ((match.minds ??= {})[role] ??= memory ?? {}) : memory;
}

export function rememberDiscussion(memory, message, text) {
  const { id, actor, channel, day } = message;
  const notes = (memory.notes || []).filter((note) => note.id !== id || note.channel !== channel);
  memory.notes = [...notes, { id, actor, channel, day, text }].slice(-8);
}

const skillNames = { raid: "突袭", listen: "黑客", dawn: "破晓" };
const seatLabel = (id) => id + "号";
const visibleSeat = (view, id) => view.seats.find((seat) => seat.id === id);
const earlier = /昨[天晚夜]|前一?[天晚夜]|之前|此前|先前|上一[晚夜轮]|什么时候|何时|第\s*\d+\s*[天晚夜]/;
const directive = /请|务必|建议|提议|应该|最好|不如|要不|你(?:就|先|直接)|(?:今天|今晚|本轮)(?:就|先)?[，,]?\s*(?:用|查|跟踪|拘捕)|(?:派|由|让|安排)(?:我|[1-9]\s*号)(?:去|来|执行)?(?:跟踪|拘捕|抓捕)/;
const riskQuestion = /(?:会不会|万一|如果|假如|能不能|够不够|不够|是否|可能).{0,45}(?:高官|政法委书记|高育良|双证|[一两二12]张|证据)|(?:双证|证据|高官).{0,12}(?:够不够|不够|需要几张|要几张)/;
const skillIn = (text) => Object.keys(skillNames).find((key) => text.includes(skillNames[key])) ??
  (text.includes("监听") ? "listen" : undefined);

function mentionedAction(text) {
  const pair = /(?:情报(?:查|验)?|查|验)\s*([1-9])\s*号\s*(?:、|,|和|与|以及)\s*([1-9])\s*号/.exec(text) ??
    /对\s*([1-9])\s*号\s*(?:、|,|和|与|以及)\s*([1-9])\s*号\s*(?:使用|用)情报/.exec(text);
  if (pair) return { kind: "intel", target: Number(pair[1]), targets: pair.slice(1).map(Number) };
  const action = /(?:(拘捕|抓捕|抓)|(跟踪)|(?:情报(?:查|验)?|查|验))(?:过|了|一下)?\s*([1-9])\s*号/.exec(text);
  if (action) return { kind: action[1] ? "arrest" : action[2] ? "follow" : "intel", target: Number(action[3]) };
  const intel = /对\s*([1-9])\s*号(?:使用|用)情报/.exec(text);
  if (intel) return { kind: "intel", target: Number(intel[1]) };
  const kind = Object.keys(dayActions).find((key) => text.includes(dayActions[key].label));
  if (kind) return { kind };
  return null;
}

function readAuditIntent(view, { text: raw, actor }) {
  const text = raw.normalize("NFKC");
  const skill = skillIn(text);
  const action = mentionedAction(text);
  if (riskQuestion.test(text)) {
    const highOffice = /([1-9])\s*号.{0,6}(?:政法委书记|高官|高育良)/.exec(text);
    const target = Number(highOffice?.[1]) || action?.target || Number(/([1-9])\s*号/.exec(text)?.[1]) || undefined;
    return { type: "risk", target };
  }
  const dayAsked = Number(/第\s*(\d+)\s*[天晚夜]/.exec(text)?.[1]) || undefined;
  const current = /今天|今晚|现在|本轮/.test(text);
  if ((action || skill || /执行|结果|拍板/.test(text)) && earlier.test(text) &&
      dayAsked !== view.day && !current) {
    return { type: "outcome", kind: skill || action?.kind, target: skill ? undefined : action?.target,
      day: dayAsked ?? (/昨[天晚夜]|上一[晚夜]/.test(text) ? view.day - 1 : undefined) };
  }
  // Only positive, present-tense suggestions can alter a draft or register a skill.
  const segments = text.split(/[。！？?；;\n]|[，,](?=\s*(?:明天|后天|次日))/).filter((segment) =>
    (!earlier.test(segment) || /今天|今晚|现在|本轮/.test(segment)) &&
      !/不要|不能|不用|不会|无权|明天|后天|次日|别.{0,6}(?:跟踪|拘捕|抓|监听|突袭|情报)/.test(segment))
    .map((segment) => earlier.test(segment) ? segment.slice(segment.search(/今天|今晚|现在|本轮/)) : segment);
  const actionText = segments.find((segment) => directive.test(segment) && mentionedAction(segment)?.target);
  const proposal = actionText ? mentionedAction(actionText) : null;
  if (proposal && proposal.kind !== "intel") {
    const member = /(?:派|由|让|安排)\s*(我|[1-9]\s*号)/.exec(actionText)?.[1];
    proposal.member = member === "我" ? actor : Number(member?.[0]) || undefined;
  }
  const skillText = segments.find((segment) => skillIn(segment) && /(?:请|建议|不如|要不|务必|发动|你(?:就|先|直接)|吧)/.test(segment));
  const hold = (!earlier.test(text) || current) &&
    /(?:技能|突袭|黑客|破晓).{0,12}(?:跳过|先留着|先留|别用|暂缓)|(?:先别|不用|不要|不发动).{0,8}(?:技能|突袭|黑客|破晓)/.test(text);
  const owner = Number(/([1-9])\s*号(?:的技能|发不发动)|(?:^|请|让|由)([1-9])\s*号(?:你)?发动/.exec(text)?.slice(1).find(Boolean)) || undefined;
  const registration = hold ? { kind: "hold", skill, owner } : skillText ? {
    kind: skillIn(skillText),
    target: Number(/(?:突袭|黑客(?:监听)?|监听)\s*([1-9])\s*号/.exec(skillText)?.[1] ||
      /对\s*([1-9])\s*号.{0,4}(?:突袭|黑客|监听)/.exec(skillText)?.[1]) || undefined,
    owner,
  } : null;
  if (proposal || registration) return { type: "proposal", action: proposal, registration };
  if ((action || skill) && !action?.target && /规则|倒计时/.test(text)) return { type: "rules" };
  if (skill || /技能|发不发动/.test(text)) {
    return { type: "skill", kind: skill, owner };
  }
  if (/拍板|谁决定|怎么安排|怎么行动|什么计划|现在怎么走/.test(text) ||
      action && /谁|什么|哪|[?]|吗|呢/.test(text)) return { type: "current" };
  return null;
}

export function auditIntent(view, incoming = []) {
  for (const line of [...incoming].reverse()) {
    const intent = readAuditIntent(view, line);
    if (intent) return intent;
  }
  return null;
}

export function auditConversation(view, channel) {
  return roles[view.self.role].faction === "audit" && teamConversation(view, channel);
}

export function teamConversation(view, channel) {
  const side = roles[view.self.role].faction;
  if (side === "middle") return false;
  if (channel === side) return true;
  if (!channel?.startsWith("dm:")) return false;
  const peer = channel.split(":").slice(1).map(Number).find((id) => id !== view.self.id);
  return roles[visibleSeat(view, peer)?.role]?.faction === side;
}

export function outsideTeamDm(view, channel) {
  return channel?.startsWith("dm:") && !teamConversation(view, channel);
}

export function reviewTactics(view, job, intent) {
  const skill = intent?.registration?.skill ?? intent?.registration?.kind;
  return job.purpose === "speech" && !job.briefed && job.priority <= 2 && intent?.type === "proposal" &&
    auditConversation(view, job.channel) && Boolean(
      intent.action && view.day > 1 && view.chief === view.self.id ||
      view.auditSkill && (skill === view.auditSkill || skill === "hold") &&
        (!intent.registration?.owner || intent.registration.owner === view.self.id));
}

export function currentProposal(view, mind) {
  const plan = mind?.proposal;
  if (!plan || plan.day !== view.day || view.chief !== view.self.id) return null;
  return checkProposal(view, plan);
}

export function checkProposal(view, candidate) {
  if (!candidate || view.dayActionWindow === "closed" || view.chief !== view.self.id ||
      typeof candidate.kind !== "string" || !Object.hasOwn(dayActions, candidate.kind)) return null;
  if (candidate.kind === "intel") {
    const targets = intelTargets(candidate, view.auditRules?.intelLimit);
    if (!targets.length || targets.some((id) => !auditTargetAllowed("intel", visibleSeat(view, id)))) return null;
    return { kind: "intel", target: targets[0], ...(targets.length > 1 ? { targets } : {}) };
  }
  const target = visibleSeat(view, candidate.target);
  if (!auditTargetAllowed(candidate.kind, target)) return null;
  const member = auditMembers(view, candidate.kind).find((seat) => seat.id === candidate.member);
  if (!member) return null;
  if (candidate.kind === "arrest" && member.id === view.self.id &&
      view.cards.filter((card) => card.target === target.id).length < (target.role === "political" ? 2 : 1)) return null;
  return { kind: candidate.kind, target: target.id, member: member.id };
}

export function sameDayAction(left, right) {
  if (!left || !right || left.kind !== right.kind) return false;
  if (left.kind !== "intel") return left.target === right.target && left.member === right.member;
  const targets = intelTargets(left);
  const other = intelTargets(right);
  return targets.length > 0 && targets.length === other.length && targets.every((id) => other.includes(id));
}

export function saveProposal(mind, day, action, job, evidence) {
  if (!action) {
    delete mind.proposal;
    return null;
  }
  const before = mind.proposal;
  if (before?.day === day && sameDayAction(before, action)) return before;
  mind.proposal = { ...action, day, job, ...(evidence ? { evidence } : {}) };
  return mind.proposal;
}

export function nightPlanRevision(view) {
  return JSON.stringify([view.followed, view.self.allegiance, view.seats.map(({ status }) => status),
    view.inbox.filter(({ kind }) => kind === "warning").at(-1), view.cards]);
}

export function checkNightPlan(context, proposal) {
  const { view, nightPlanning } = context;
  if (!nightPlanning || !proposal || typeof proposal !== "object" || Array.isArray(proposal)) return null;
  const { prelude, night } = proposal;
  const result = {};
  if (prelude !== undefined) {
    if (!nightPlanning.prelude.includes(prelude?.kind) || skillActions[prelude.kind].target &&
        visibleSeat(view, prelude.target)?.status !== "active" ||
        prelude.kind === "survey" && prelude.deliver !== undefined && typeof prelude.deliver !== "boolean") return null;
    const { kind, target, deliver } = prelude;
    result.prelude = { kind, ...(skillActions[kind].target ? { target } : {}), ...(kind === "survey" ? { deliver: deliver === true } : {}) };
  }
  if (night !== undefined) {
    const { kind, target } = night ?? {};
    if (typeof kind !== "string" || !Object.hasOwn(nightActions, kind) || nightPlanning.balance === null) return null;
    if (nightPlanning.balance < nightActions[kind].cost &&
        !(nightPlanning.canWaiveFee && (result.prelude?.kind === "favor" || view.freeAction))) return null;
    if (nightActions[kind].target && (target === view.self.id || visibleSeat(view, target)?.status !== "active")) return null;
    result.night = { kind, ...(nightActions[kind].target ? { target } : {}) };
  }
  return result.prelude || result.night ? result : null;
}

export function newEvidenceReport(game, holder, claims = morningEvidence(game, holder)) {
  return claims.map(({ target, added, total, sources }) => {
    const expired = game.players[target - 1].status !== "active";
    const provenance = sources.map(({ source, count }) => sources.length === 1 ? source : source + count + "张").join("、");
    return "我有" + total + "张针对" + seatLabel(target) + "的证据，昨晚新收到" + added + "张。" +
      (provenance ? "来源为" + provenance + "。" : "") +
      (expired ? seatLabel(target) + "已离场，这些证据已失效。" : "");
  }).join(" ");
}

export function checkRegistration(view, candidate) {
  if (!candidate || !view.auditSkill || !["hold", view.auditSkill].includes(candidate.kind)) return null;
  if (candidate.kind === "raid" || candidate.kind === "listen") {
    const target = Number.isInteger(candidate.target) && visibleSeat(view, candidate.target);
    if (!auditTargetAllowed(candidate.kind, target)) return null;
    return { type: "auditSkill", kind: candidate.kind, target: target.id };
  }
  return { type: "auditSkill", kind: candidate.kind };
}

export function roundFacts(view, mind) {
  return {
    decisionMaker: view.dayActionWindow === "closed" ? null : view.chief ?? null,
    rules: {
      regularToday: view.dayActionWindow !== "closed",
      submitNow: view.dayActionWindow === "submit",
      followWithListen: true,
      raidNeedsEvidence: false,
    },
    proposal: currentProposal(view, mind),
    registeredSkill: view.auditChoice,
    skills: (view.teamSkills || []).map(({ id, role, choice }) => ({ id, kind: roles[role].key, choice })),
    outcomes: view.auditHistory || [],
  };
}

export function describeRuleState({ view, round }, rule) {
  if (rule === "raidNeedsEvidence") return "突袭不需要证据。误抓没有【违法】的人会限制接下来两个白天的纪检行动。";
  const together = "跟踪与陆亦可白天登记的黑客可以同夜生效。跟踪在白天拍板提交，取证在夜末结算。";
  if (rule === "followWithListen") return together;
  if (view.day === 1) return "第1天没有纪检常规行动。个人技能可以白天登记，倒计时结束后锁定。";
  if (!round.rules.regularToday) return "裁判当前没有在岗拍板人，无法提交纪检常规行动。";
  const timing = round.rules.submitNow ? "倒计时已结束，决策者现在可提交" : "倒计时结束后，决策者可提交";
  return "第" + view.day + "天，" + timing + "情报、拘捕或跟踪。" + together;
}

function describeSkill({ view, round }, intent) {
  const skill = intent.kind ?? intent.registration?.skill ?? intent.registration?.kind;
  const owner = intent.owner ?? intent.registration?.owner;
  const entry = round.skills.find((item) => owner ? item.id === owner :
    skill && skill !== "hold" ? item.kind === skill : item.id === view.self.id);
  if (!entry) return "每张纪检技能卡由对应角色本人登记，锁卡前可以讨论。";
  const name = skillNames[entry.kind];
  const own = entry.id === view.self.id;
  const status = entry.choice === "spent" ? "已经用过" : entry.choice === "hold" ? "本轮登记了跳过" :
    entry.choice ? "本轮已登记" : "本轮还未登记";
  if (!own) return name + "由" + seatLabel(entry.id) + "本人登记。" + name + status + "。";
  const registered = round.registeredSkill;
  if (registered && registered.kind !== "hold") return "我已登记" + name +
    (registered.target ? seatLabel(registered.target) : "") + "，入夜前还可以改。";
  if (view.self.suspended) return "我现在停职，不能登记" + name + "。";
  if (registered?.kind === "hold") return "我本轮登记了跳过技能，入夜前还可以改。";
  return "我的" + name + status + "。";
}

export function describeAuditState(context, topic) {
  const { view, round } = context;
  if (!round) return "";
  const intent = context.intent ?? auditIntent(view, context.incoming) ?? {};
  const subject = topic ?? intent.type;
  if (subject === "rules") return describeRuleState(context);
  if (subject === "risk") {
    const target = intent.target ? seatLabel(intent.target) : "目标";
    const planned = round.proposal?.kind === "arrest" && round.proposal.target === intent.target ? round.proposal : null;
    return "若" + target + "是政法委书记，须同一个在岗执行人持两张指向他的证据。其他座位的拘捕结果只适用于各自的案子。" +
      (planned ? "目前草案是派" + seatLabel(planned.member) + "拘捕" + target + "。稳妥做法是让同一个人继续跟踪、收齐第二张。" :
        "若手里只有一张，可让原持证人继续接收跟踪证据。") + "单次拘捕失败也有多种可能。";
  }
  if (subject === "outcome") {
    const last = round.outcomes.findLast((row) => (!intent.kind || row.kind === intent.kind) &&
      (!intent.target || (row.kind === "intel" ? intelTargets(row).includes(intent.target) : row.target === intent.target)) &&
      (!intent.day || row.day === intent.day));
    if (last) return describeOutcome(view, last);
    return view.day === 1 ? "第一夜还未开始，首日只有个人技能登记。" : "我可见的裁判记录里没有这项行动的结果。";
  }
  if (subject === "skill" || subject === "proposal" && !intent.action && intent.registration) return describeSkill(context, intent);
  if (view.day === 1) return "首日先讨论线索，今天没有纪检常规行动。个人技能由各自登记，倒计时结束时锁定。";
  const discussion = describeAction(view, round.proposal);
  if (subject === "proposal" && intent.action) {
    const { action } = intent;
    const proposed = describeAction(view, action);
    if (sameDayAction(round.proposal, { ...action, member: action.member ?? round.proposal?.member })) {
      return "已把" + discussion + "记为今天的草案，等正式提交。";
    }
    return "收到建议，" + proposed + "。" + (discussion ? "目前草案仍是" + discussion + "。" :
      round.decisionMaker === view.self.id ? "我会在拍板前核对这个方案。" :
        round.decisionMaker ? "今天由" + seatLabel(round.decisionMaker) + "拍板。" : "目前没有在岗决策者。");
  }
  if (discussion) return "今天的草案是" + discussion + "，等待正式提交。";
  if (round.decisionMaker === view.self.id) return "今天我来拍板。目标和执行人还在商量。";
  return round.decisionMaker ? "今天由" + seatLabel(round.decisionMaker) + "拍板，我可以先给建议。" : "目前没有在岗决策者。";
}

export function describeAction(view, action) {
  if (!action) return "";
  if (action.kind === "intel") {
    return "查" + intelTargets(action).map(seatLabel).join("、") +
      (view.intelBasis === "behavior" ? "上一夜有无违法行为" : "上一夜结束时是否持有【违法】");
  }
  const target = seatLabel(action.target);
  if (action.kind === "follow") return "跟踪" + target + (action.member ? "，由" + seatLabel(action.member) + "接收证据" : "");
  return (action.member ? "派" + seatLabel(action.member) : "") + "拘捕" + target;
}

function describeOutcome(view, row) {
  if (row.type === "auditSkill") {
    const name = skillNames[row.kind];
    const target = row.target ? seatLabel(row.target) : "";
    if (row.kind === "dawn") return "第" + row.day + "天发动了破晓，第" + row.effectiveDay + "天才生效。";
    return "第" + row.day + "夜已发动" + name + (target ? "，目标是" + target : "") + "。";
  }
  const action = describeAction(view, row);
  const result = { blocked: "裁判返回未能执行，具体原因未公布", pending: "正在处理", rescued: "目标被营救", executed: "已执行" };
  const dawn = row.dawn ? "，本次拘捕由破晓生效" : "";
  const notices = [];
  if (row.status === "executed" && row.kind === "intel") {
    const targets = intelTargets(row);
    notices.push(...view.inbox.filter((entry) => entry.day === row.day && entry.kind === "intel" && targets.includes(entry.target)));
  } else if (row.status === "executed" && row.kind === "follow" && row.member === view.self.id) {
    const receipt = view.inbox.findLast((entry) => entry.day === row.day && entry.target === row.target &&
      (entry.kind === "evidence" || entry.kind === "follow") && typeof entry.found === "boolean");
    if (receipt) notices.push(receipt);
  }
  return "第" + row.day + "天提交的行动是" + action + "。" + result[row.status] + dawn + "。" + notices.map((entry) => entry.text).join("");
}

export function decisionRevision(context) {
  const { view, round } = context;
  if (context.purpose === "auditSkill") {
    // A teammate leaving a skill blank has the same effect as registering a skip.
    const skills = round?.skills?.map((skill) => skill.id !== view.self.id && skill.choice === "hold" ?
      { ...skill, choice: null } : skill);
    return JSON.stringify([{ ...round, skills }, view.auditChoice, view.cards, view.inbox]);
  }
  const planning = ["dayPlan", "dayAction"].includes(context.purpose);
  const recent = planning ? Object.entries(context.threads || {})
    .map(([channel, messages]) => [channel, messages.at(-1)?.id]) : undefined;
  const note = planning ? context.memory?.notes?.at(-1) : undefined;
  return JSON.stringify([round ?? null, view.auditChoice, recent, note, planning ? context.knownFacts?.evidence : undefined]);
}
