import { channelFor, decisionMaker, faction, inOffice, live } from "./match.js";

const replyDelay = 1200;
const channelGap = { public: 1700, audit: 1000, corrupt: 1000 };
const conversationNotices = new Set(["rescue", "arrested", "dead", "escaped", "intel", "follow", "blockade"]);
export const publicLead = (text) => /[?？]|证据|线索|举报|通报|身份|查到|可疑|怀疑|怎么看|想找/.test(text);
export const dmKey = (a, b) => "dm:" + Math.min(a, b) + ":" + Math.max(a, b);

function discussionVoters(match, seats, now) {
  if (match.game.phase !== "day" || now >= match.game.until) return [];
  return match.game.players.filter((player) => live(player) && seats[player.id - 1]?.kind === "human");
}

export function discussionProgress(match, seats, now, viewer) {
  const voters = discussionVoters(match, seats, now);
  if (!voters.length) return null;
  const finished = voters.filter(({ id }) => match.finishedDiscussion?.includes(id)).length;
  return { finished, total: voters.length, ready: match.finishedDiscussion?.includes(viewer) ?? false,
    waiting: finished === voters.length };
}

export function setDiscussionReady(match, seats, now, seat, ready) {
  if (match.pausedAt || typeof ready !== "boolean" || !discussionVoters(match, seats, now).some(({ id }) => id === seat)) return false;
  const has = match.finishedDiscussion?.includes(seat) ?? false;
  if (ready && !has) (match.finishedDiscussion ??= []).push(seat);
  if (!ready && has) match.finishedDiscussion = match.finishedDiscussion.filter((id) => id !== seat);
  return true;
}

function requiredDiscussionJob(job) {
  return job.purpose === "auditSkill" || job.purpose === "dayPlan" ||
    job.purpose === "speech" && (job.invitation || job.reply && job.priority <= 2);
}

export function accelerateDiscussion(match, seats, now) {
  const progress = discussionProgress(match, seats, now);
  match.closingDiscussion = Boolean(progress?.waiting && !match.pausedAt);
  if (!match.closingDiscussion) return false;
  const pending = match.jobs.filter(requiredDiscussionJob);
  for (const job of pending) {
    if (!job.expires) job.due = Math.min(job.due, now);
  }
  if (pending.length) return false;
  match.game.until = now;
  match.closingDiscussion = false;
  const decision = match.jobs.find((job) => job.purpose === "dayAction");
  if (decision && !decision.expires) decision.due = now;
  return true;
}

export function queueJob(match, seat, purpose, due, fields = {}) {
  const job = { id: ++match.jobId, seat, purpose, due, expires: 0, ...fields };
  match.jobs.push(job);
  return job;
}

export function queueReply(match, seats, message, now, parent) {
  const { actor, channel, id, text } = message;
  const directMessage = channel.startsWith("dm:");
  if (parent && (channel === "public" || directMessage && !parent.initiated || parent.depth >= 1)) return;
  const normalized = text.normalize("NFKC");
  const address = channel === "public" ? /(?:^|[^0-9])([1-9])\s*号/.exec(normalized) :
    /^\s*([1-9])\s*号\s*(?:[,，:：]|你)|@([1-9])\s*号/.exec(normalized);
  const mentioned = directMessage ? channel.split(":").slice(1).map(Number).find((seat) => seat !== actor) :
    Number(address?.[1] ?? address?.[2]);
  if (channel === "public" && !mentioned && !publicLead(text)) return;
  const bots = match.game.players.filter((player) => player.id !== actor && live(player) &&
    seats[player.id - 1]?.kind === "computer" && channelFor(match.game, player.id, channel));
  const waiting = (seat) => match.jobs.filter((job) => job.purpose === "speech" && job.seat === seat &&
    job.channel === channel && !job.expires && !job.plan && !job.briefed);
  const named = bots.find((player) => player.id === mentioned);
  if (mentioned && !named && (directMessage || channel === "public" || seats[mentioned - 1]?.kind === "human" &&
      channelFor(match.game, mentioned, channel))) return;
  const chief = channel === "audit" && !parent && decisionMaker(match.game)?.id;
  const bot = named || bots.find((player) => player.id === chief) ||
    bots.find((player) => waiting(player.id).some((job) => job.reply?.actor === actor)) ||
    bots.sort((a, b) => (match.lastSpoke?.[a.id] || 0) - (match.lastSpoke?.[b.id] || 0))
      .find((player) => !waiting(player.id).some((job) => job.reply));
  if (!bot) return;

  const queued = waiting(bot.id);
  if (parent && queued.some((job) => job.reply && job.priority <= 2)) return;
  const pending = queued.find((job) => job.reply?.actor === actor) || queued.find((job) => !job.reply);
  const priority = parent ? 3 : directMessage ? 0 : named ? 1 : 2;
  const reply = { actor, first: pending?.reply?.first ?? id, last: id };
  const fields = { channel, reply, priority, depth: parent ? (parent.depth || 0) + 1 : 0 };
  if (pending) Object.assign(pending, fields, { due: now + replyDelay });
  else queueJob(match, bot.id, "speech", now + replyDelay, fields);
}

export function queuePublicNotice(match, bots, now) {
  const notice = match.game.public.findLast((entry) => entry.id > (match.lastDiscussionNotice ?? 0) &&
    entry.day >= match.game.day - 1 && conversationNotices.has(entry.kind));
  if (!notice || !bots.length) return false;
  const speaker = bots.find((bot) => bot.id === notice.target) ?? bots.find((bot) => bot.id === notice.actor) ??
    [...bots].sort((a, b) => (match.lastSpoke?.[a.id] ?? 0) - (match.lastSpoke?.[b.id] ?? 0))[0];
  match.lastDiscussionNotice = notice.id;
  queueJob(match, speaker.id, "speech", now + 2500, { channel: "public", notice: notice.id });
  return true;
}

export function queueOutreach(match, seats, now, prompted) {
  const { game } = match;
  const days = (match.contactDays ??= {});
  const candidates = game.players.filter((player) => live(player) && faction(player) === "middle" &&
    seats[player.id - 1]?.kind === "computer" && days[player.id] !== game.day);
  if (!candidates.length) return;
  const speaker = candidates.find((player) => game.evidence.some((card) => card.holder === player.id)) ??
    (prompted ? candidates[(game.day - 1) % candidates.length] : undefined);
  if (!speaker) return;
  days[speaker.id] = game.day;
  queueJob(match, speaker.id, "speech", now + 4300, { outreach: true, priority: 4 });
}

export function queueAuditContact(match, seats, message, now) {
  const { actor, channel, text } = message;
  if (channel !== "public" || !/(?:纪检|反贪).{0,18}(?:联系|私信|私聊|接洽)|(?:联系|私信|私聊|接洽).{0,18}(?:纪检|反贪)/.test(text)) return false;
  const { game } = match;
  if (match.auditContacts?.[actor] === game.day) return true;
  const available = game.players.filter((player) => player.id !== actor && inOffice(game, player) &&
    seats[player.id - 1]?.kind === "computer");
  const member = available.find((player) => player === decisionMaker(game)) ?? available[0];
  if (!member) return false;
  (match.auditContacts ??= {})[actor] = game.day;
  queueJob(match, member.id, "speech", now + replyDelay, { outreach: true, invitation: { peer: actor, messageId: message.id }, priority: 2 });
  return true;
}

export function jobTime(match, job) {
  if (match.closingDiscussion && !job.expires && job.purpose === "speech" && !requiredDiscussionJob(job)) return Infinity;
  if (!["speech", "dayPlan"].includes(job.purpose) || job.expires) return job.due || job.expires;
  const blocking = match.jobs.filter((other) => ["speech", "dayPlan"].includes(other.purpose) &&
    (other.seat === job.seat || other.channel && other.channel === job.channel));
  return Math.max(job.due, match.closingDiscussion ? 0 : match.chatReady?.[job.channel] || 0, ...blocking.map((other) => other.expires));
}

export function jobPriority(job) {
  if (job.expires) return -2;
  return job.purpose === "speech" ? (job.priority ?? 3) : -1;
}

export function budgetReason(limit, calls, job) {
  const remaining = limit - calls;
  if (remaining <= 0) return "request_budget_reached";
  if (job.purpose !== "speech") return null;
  const reserve = Math.min(40, Math.ceil(limit / 4));
  if (remaining <= Math.ceil(reserve / 2)) return "action_budget_reserved";
  const humanPrivateReply = job.reply && job.priority <= 2 && job.channel !== "public";
  return remaining <= reserve && !humanPrivateReply ? "discussion_budget_reserved" : null;
}

export function spoken(match, job, now) {
  (match.lastSpoke ??= {})[job.seat] = now;
  (match.chatReady ??= {})[job.channel] = now + (channelGap[job.channel] ?? 450);
}
