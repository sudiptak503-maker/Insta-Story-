// =========================================================================
// VIBELY SAFE MILESTONE LOCK, HISTORY AUDIT & DOUBLE WITHDRAWAL FIX MODULE
// File: vb-milestone-fix.js (Load immediately after app.js in index.html)
// =========================================================================
import { getApps, getApp, initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import {
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  addDoc,
  query,
  where,
  orderBy,
  limit,
  runTransaction
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

(function initVibelySafeMilestoneAndAuditModule() {
  const firebaseConfig = {
    apiKey: "AIzaSyD5ZsNOaprK3pJafOmRZYbC-s-HLAK-Msg",
    authDomain: "insta-story-da3ac.firebaseapp.com",
    projectId: "insta-story-da3ac",
    storageBucket: "insta-story-da3ac.firebasestorage.app",
    messagingSenderId: "65354990535",
    appId: "1:65354990535:web:f8ae3a7a51ff929f108fe2"
  };

  const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
  const auth = getAuth(app);
  const db = getFirestore(app);

  // Stop any legacy ticker from app.js so it can never overwrite creatorMilestones
  if (typeof window.vbStopMilestoneTicker === 'function') {
    try { window.vbStopMilestoneTicker(); } catch (e) {}
  }

  const EXPIRE_MS = 24 * 60 * 60 * 1000;
  const WITHDRAW_REQUIRED_STREAK = 15;
  const WITHDRAW_FEE_PERCENT = 10;
  const ADMIN_EMAILS = ['sudeep@gmail.com', 'admin@gmail.com'];

  const MILESTONES = [
    { id: 'reel_1',   category: 'reel',  target: 1,   rupees: 2,   coins: 200,   icon: 'fa-clapperboard', title: 'Upload 1 Reel',       labelEn: '1 Reel Uploaded' },
    { id: 'reel_10',  category: 'reel',  target: 10,  rupees: 30,  coins: 3000,  icon: 'fa-clapperboard', title: 'Upload 10 Reels',     labelEn: '10 Reels Uploaded' },
    { id: 'reel_50',  category: 'reel',  target: 50,  rupees: 60,  coins: 6000,  icon: 'fa-clapperboard', title: 'Upload 50 Reels',     labelEn: '50 Reels Uploaded' },
    { id: 'reel_100', category: 'reel',  target: 100, rupees: 150, coins: 15000, icon: 'fa-clapperboard', title: 'Upload 100 Reels',    labelEn: '100 Reels Uploaded' },
    { id: 'story_5',  category: 'story', target: 5,   rupees: 5,   coins: 500,   icon: 'fa-fire',         title: '5-Day Story Streak',  labelEn: '5-Day Story Streak' },
    { id: 'story_10', category: 'story', target: 10,  rupees: 20,  coins: 2000,  icon: 'fa-fire',         title: '10-Day Story Streak', labelEn: '10-Day Story Streak' },
    { id: 'story_30', category: 'story', target: 30,  rupees: 50,  coins: 5000,  icon: 'fa-fire',         title: '30-Day Story Streak', labelEn: '30-Day Story Streak' },
    { id: 'post_10',  category: 'post',  target: 10,  rupees: 20,  coins: 2000,  icon: 'fa-image',        title: 'Upload 10 Posts',     labelEn: '10 Posts Uploaded' },
    { id: 'post_50',  category: 'post',  target: 50,  rupees: 50,  coins: 5000,  icon: 'fa-image',        title: 'Upload 50 Posts',     labelEn: '50 Posts Uploaded' },
    { id: 'post_100', category: 'post',  target: 100, rupees: 100, coins: 10000, icon: 'fa-image',        title: 'Upload 100 Posts',    labelEn: '100 Posts Uploaded' }
  ];

  const MILESTONE_BY_ID = new Map(MILESTONES.map(m => [m.id, m]));
  const CATEGORY_META = {
    reel:  { label: '🎬 Reels Missions', unit: 'reels' },
    story: { label: '🔥 Story Streak Missions', unit: 'days' },
    post:  { label: '📸 Post Missions', unit: 'posts' }
  };

  const toNum = (v, fb = 0) => {
    if (v === undefined || v === null || v === '') return fb;
    const n = Number(v);
    return Number.isFinite(n) ? n : fb;
  };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
  const isAdmin = () => {
    const email = (auth.currentUser?.email || '').toLowerCase();
    return ADMIN_EMAILS.includes(email);
  };
  const dateKeyOffset = (daysOffset = 0, baseMs = Date.now()) => {
    const b = new Date(baseMs);
    const d = new Date(b.getFullYear(), b.getMonth(), b.getDate() + daysOffset);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const calcStreak = (datesArr, nowMs = Date.now()) => {
    const uniq = new Set((datesArr || []).filter(d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)));
    if (!uniq.size) return 0;
    let cursor = uniq.has(dateKeyOffset(0, nowMs)) ? 0 : (uniq.has(dateKeyOffset(-1, nowMs)) ? -1 : null);
    if (cursor === null) return 0;
    let streak = 0;
    while (uniq.has(dateKeyOffset(cursor, nowMs)) && streak < 400) {
      streak++;
      cursor--;
    }
    return streak;
  };
  const fmtRem = (ms) => {
    const r = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(r / 3600);
    const m = Math.floor((r % 3600) / 60);
    const s = r % 60;
    return `${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
  };
  const normalizeWdStatus = (raw) => {
    const s = String(raw || 'Pending');
    if (s === 'Verified' || s === 'Paid') return 'Paid';
    if (s === 'Processing' || s === 'In Progress') return 'Processing';
    if (s === 'Rejected' || s === 'Cancelled (Duplicate)') return 'Rejected';
    return 'Pending';
  };

  /* =========================================================
     STRICT TRANSACTION CLASSIFIERS (ZERO FALSE POSITIVES)
     ========================================================= */
  const NON_MILESTONE_KEYWORDS = [
    'activity reward', 'daily login', 'daily creator', 'daily post',
    'daily extra', 'saved reward', 'weekly mission', 'monthly bonus',
    'withdrawal refund', 'adjustment', 'duplicate', 'reversal'
  ];

  // Matches ONLY One-Time Creator Milestone earn transactions
  function identifyOneTimeMilestoneTx(tx) {
    if (!tx || tx.type !== 'earn' || tx.isDuplicateAdjustment) return null;
    const amt = toNum(tx.amount, 0);
    if (amt <= 0) return null;

    if (tx.milestoneId && MILESTONE_BY_ID.has(tx.milestoneId)) {
      const def = MILESTONE_BY_ID.get(tx.milestoneId);
      return amt === def.coins ? def : null;
    }

    const title = String(tx.title || '').trim();
    const low = title.toLowerCase();
    if (!low) return null;
    if (NON_MILESTONE_KEYWORDS.some(k => low.includes(k))) return null;

    const looksLikeMilestone =
      low.startsWith('milestone reward:') ||
      low.includes('milestone reward') ||
      low.includes('creator milestone') ||
      low.includes('মাইলস্টোন');
    if (!looksLikeMilestone) return null;

    // 1. Exact labelEn + exact coin amount match (highest precision)
    for (const def of MILESTONES) {
      if (low.includes(def.labelEn.toLowerCase()) && amt === def.coins) {
        return def;
      }
    }

    // 2. Fallback strict target + category + exact coin amount match
    for (const def of MILESTONES) {
      if (amt !== def.coins) continue;
      const numRe = new RegExp(`(^|[^0-9])${def.target}([^0-9]|$)`);
      if (!numRe.test(low)) continue;
      if (def.category === 'reel' && (low.includes('reel') || low.includes('রিল'))) return def;
      if (def.category === 'post' && (low.includes('post') || low.includes('পোস্ট'))) return def;
      if (def.category === 'story' && (low.includes('story') || low.includes('streak') || low.includes('স্টোরি'))) return def;
    }
    return null;
  }

  function isWithdrawalSpendTx(tx) {
    if (!tx || tx.type !== 'spend' || tx.isDuplicateAdjustment) return false;
    const low = String(tx.title || '').toLowerCase();
    return low.includes('upi withdrawal') || low.includes('withdrawal request');
  }

  function isWithdrawalRefundTx(tx) {
    if (!tx || tx.type !== 'earn' || tx.isDuplicateAdjustment) return false;
    const low = String(tx.title || '').toLowerCase();
    return low === 'withdrawal refund' || low.startsWith('withdrawal refund');
  }

  /* =========================================================
     CORE AUDIT ANALYZER (READ-ONLY PREVIEW — CHANGES NOTHING)
     ========================================================= */
  function analyzeUserAudit(uid, uData, txDocs, realPosts, realReels, wdDocs) {
    const safeU = uData || {};
    const reversedDupTxIds = new Set(Array.isArray(safeU.reversedDuplicateTxIds) ? safeU.reversedDuplicateTxIds : []);
    const reversedWdFixIds = new Set(Array.isArray(safeU.reversedWithdrawFixIds) ? safeU.reversedWithdrawFixIds : []);

    // 1. Collect ALL permanently claimed one-time milestones from every source
    const claimedSet = new Set(
      (Array.isArray(safeU.claimedMilestoneIds) ? safeU.claimedMilestoneIds : []).filter(id => MILESTONE_BY_ID.has(id))
    );
    const rawMsMap = (safeU.creatorMilestones && typeof safeU.creatorMilestones.milestones === 'object')
      ? safeU.creatorMilestones.milestones
      : {};
    Object.entries(rawMsMap).forEach(([id, val]) => {
      if (MILESTONE_BY_ID.has(id) && val && val.status === 'claimed') {
        claimedSet.add(id);
      }
    });

    // 2. Group One-Time Milestone earn transactions by milestoneId
    const msGroups = new Map();
    txDocs.forEach(tx => {
      const def = identifyOneTimeMilestoneTx(tx);
      if (!def) return;
      claimedSet.add(def.id);
      if (!msGroups.has(def.id)) msGroups.set(def.id, []);
      msGroups.get(def.id).push({ ...tx, _def: def });
    });

    // Keep the earliest 1st valid claim; mark 2nd/3rd+ as duplicate to deduct
    const duplicateMilestoneTxs = [];
    const duplicateMilestoneBreakdown = [];
    msGroups.forEach((arr, msId) => {
      arr.sort((a, b) => toNum(a.timestamp, 0) - toNum(b.timestamp, 0));
      if (arr.length <= 1) return;
      const extras = arr.slice(1).filter(tx => !tx.duplicateReversed && !reversedDupTxIds.has(tx.id));
      if (extras.length > 0) {
        const def = MILESTONE_BY_ID.get(msId);
        const coinsSum = extras.reduce((s, x) => s + toNum(x.amount, 0), 0);
        extras.forEach(x => duplicateMilestoneTxs.push(x));
        duplicateMilestoneBreakdown.push({
          milestoneId: msId,
          title: def.labelEn,
          rupees: def.rupees,
          totalClaims: arr.length,
          extraCount: extras.length,
          deductCoins: coinsSum
        });
      }
    });
    const duplicateMilestoneCoins = duplicateMilestoneTxs.reduce((s, x) => s + toNum(x.amount, 0), 0);

    // 3. Check Double Withdrawal Deductions & Double Withdrawal Refunds
    const wdList = [...(wdDocs || [])].sort((a, b) => toNum(a.timestamp, 0) - toNum(b.timestamp, 0));
    const wdByTxId = new Map();
    wdList.forEach(w => { if (w.transactionId) wdByTxId.set(w.transactionId, w); });

    // 3A. Double Withdrawal Refunds (earn) -> Deduct extra duplicate refund from wallet
    const refundTxs = txDocs
      .filter(isWithdrawalRefundTx)
      .sort((a, b) => toNum(a.timestamp, 0) - toNum(b.timestamp, 0));
    const rejectedWdCount = wdList.filter(w => normalizeWdStatus(w.status) === 'Rejected' && !w.duplicateCancelled).length;
    const duplicateRefundTxs = [];

    // Pair identical refund txs within 15 minutes
    const seenRefundKeep = [];
    refundTxs.forEach(tx => {
      const amt = toNum(tx.amount, 0);
      const ts = toNum(tx.timestamp, 0);
      const isCloseDup = seenRefundKeep.some(k => toNum(k.amount, 0) === amt && Math.abs(ts - toNum(k.timestamp, 0)) <= 15 * 60 * 1000);
      if (isCloseDup) {
        if (!reversedWdFixIds.has('ref_' + tx.id)) duplicateRefundTxs.push(tx);
      } else {
        seenRefundKeep.push(tx);
      }
    });
    // Also catch if total kept refunds still exceed rejected withdraw_requests (only when wdList exists)
    if (wdList.length > 0 && seenRefundKeep.length > rejectedWdCount) {
      const overflow = seenRefundKeep.slice(rejectedWdCount).filter(tx => !reversedWdFixIds.has('ref_' + tx.id));
      overflow.forEach(tx => {
        if (!duplicateRefundTxs.some(d => d.id === tx.id)) duplicateRefundTxs.push(tx);
      });
    }
    const duplicateRefundCoins = duplicateRefundTxs.reduce((s, x) => s + toNum(x.amount, 0), 0);

    // 3B. Double Withdrawal Spend (same amount deducted twice within 5 minutes)
    const spendTxs = txDocs
      .filter(isWithdrawalSpendTx)
      .sort((a, b) => toNum(a.timestamp, 0) - toNum(b.timestamp, 0));
    const doubleSpendToRefund = [];
    const doublePaidWithdraws = [];
    const keptSpends = [];

    spendTxs.forEach(tx => {
      const amt = toNum(tx.amount, 0);
      const ts = toNum(tx.timestamp, 0);
      const st = normalizeWdStatus(tx.status);
      if (st === 'Rejected') return; // already refunded

      const matchPrev = keptSpends.find(k =>
        toNum(k.amount, 0) === amt &&
        Math.abs(ts - toNum(k.timestamp, 0)) <= 5 * 60 * 1000
      );
      if (matchPrev) {
        const linkedWd = wdByTxId.get(tx.id);
        const linkedSt = linkedWd ? normalizeWdStatus(linkedWd.status) : st;
        const prevWd = wdByTxId.get(matchPrev.id);
        const prevSt = prevWd ? normalizeWdStatus(prevWd.status) : normalizeWdStatus(matchPrev.status);

        if (linkedSt === 'Paid' && prevSt === 'Paid') {
          if (!reversedWdFixIds.has('paid2_' + tx.id)) {
            doublePaidWithdraws.push({
              txId: tx.id,
              fixKey: 'paid2_' + tx.id,
              amountCoins: amt,
              timestamp: ts,
              upiId: linkedWd?.upiId || tx.upiId || ''
            });
          }
        } else if (linkedSt !== 'Rejected') {
          if (!reversedWdFixIds.has('spd_' + tx.id)) {
            doubleSpendToRefund.push({
              txId: tx.id,
              fixKey: 'spd_' + tx.id,
              wdId: linkedWd ? linkedWd.id : null,
              amountCoins: amt,
              timestamp: ts
            });
          }
        }
      } else {
        keptSpends.push(tx);
      }
    });
    const doubleSpendRefundCoins = doubleSpendToRefund.reduce((s, x) => s + toNum(x.amountCoins, 0), 0);

    // 4. Real Post & Reel Count Check
    const storedProfilePosts = toNum(safeU.postCount, 0);
    const storedCmPosts = toNum(safeU.creatorMilestones?.totalPosts, 0);
    const storedCmReels = toNum(safeU.creatorMilestones?.totalReels, 0);
    const needsCountSync =
      storedProfilePosts !== realPosts ||
      storedCmPosts !== realPosts ||
      storedCmReels !== realReels;

    const existingClaimedArr = Array.isArray(safeU.claimedMilestoneIds) ? safeU.claimedMilestoneIds : [];
    const needsClaimLockSync = Array.from(claimedSet).some(id => !existingClaimedArr.includes(id)) ||
      Array.from(claimedSet).some(id => rawMsMap[id]?.status !== 'claimed');

    const totalDeductCoins = duplicateMilestoneCoins + duplicateRefundCoins;
    const totalRefundCoins = doubleSpendRefundCoins;
    const hasAnyAction =
      duplicateMilestoneTxs.length > 0 ||
      duplicateRefundTxs.length > 0 ||
      doubleSpendToRefund.length > 0 ||
      needsCountSync ||
      needsClaimLockSync;

    return {
      uid,
      name: safeU.name || 'Unknown User',
      email: safeU.email || '',
      avatar: safeU.avatar || 'https://picsum.photos/100',
      currentBalance: toNum(safeU.walletBalance, 0),
      realPosts,
      realReels,
      storedProfilePosts,
      storedCmPosts,
      storedCmReels,
      needsCountSync,
      needsClaimLockSync,
      claimedIds: Array.from(claimedSet),
      duplicateMilestoneTxs,
      duplicateMilestoneBreakdown,
      duplicateMilestoneCoins,
      duplicateRefundTxs,
      duplicateRefundCoins,
      doubleSpendToRefund,
      doubleSpendRefundCoins,
      doublePaidWithdraws,
      totalDeductCoins,
      totalRefundCoins,
      hasAnyAction
    };
  }

  /* =========================================================
     ATOMIC AUDIT FIX EXECUTOR (IDEMPOTENT VIA runTransaction)
     ========================================================= */
  async function applyUserAuditFix(audit, options = {}) {
    if (!audit || !audit.uid) return { changed: false };
    const uid = audit.uid;
    const includeDoublePaidDeduct = !!options.deductDoublePaid;
    const userRef = doc(db, 'users', uid);
    const nowMs = Date.now();

    const txOutcome = await runTransaction(db, async (transaction) => {
      const snap = await transaction.get(userRef);
      if (!snap.exists()) return { changed: false };
      const uData = snap.data() || {};

      const revDupSet = new Set(Array.isArray(uData.reversedDuplicateTxIds) ? uData.reversedDuplicateTxIds : []);
      const revWdSet = new Set(Array.isArray(uData.reversedWithdrawFixIds) ? uData.reversedWithdrawFixIds : []);
      const claimedSet = new Set(Array.isArray(uData.claimedMilestoneIds) ? uData.claimedMilestoneIds : []);
      audit.claimedIds.forEach(id => claimedSet.add(id));

      // Re-filter strictly inside transaction so concurrent runs NEVER double-apply
      const newDupMsTxs = audit.duplicateMilestoneTxs.filter(t => !revDupSet.has(t.id));
      const newDupRefTxs = audit.duplicateRefundTxs.filter(t => !revWdSet.has('ref_' + t.id));
      const newDblSpdTxs = audit.doubleSpendToRefund.filter(t => !revWdSet.has(t.fixKey));
      const newDblPaidTxs = includeDoublePaidDeduct
        ? audit.doublePaidWithdraws.filter(t => !revWdSet.has(t.fixKey))
        : [];

      const msDeduct = newDupMsTxs.reduce((s, t) => s + toNum(t.amount, 0), 0);
      const refDeduct = newDupRefTxs.reduce((s, t) => s + toNum(t.amount, 0), 0);
      const paid2Deduct = newDblPaidTxs.reduce((s, t) => s + toNum(t.amountCoins, 0), 0);
      const spdRefund = newDblSpdTxs.reduce((s, t) => s + toNum(t.amountCoins, 0), 0);

      const oldBalance = toNum(uData.walletBalance, 0);
      const totalDeduct = msDeduct + refDeduct + paid2Deduct;
      const rawNextBal = oldBalance + spdRefund - totalDeduct;
      const newBalance = Math.max(0, rawNextBal);
      const unrecoveredShortfall = rawNextBal < 0 ? Math.abs(rawNextBal) : 0;

      newDupMsTxs.forEach(t => revDupSet.add(t.id));
      newDupRefTxs.forEach(t => revWdSet.add('ref_' + t.id));
      newDblSpdTxs.forEach(t => revWdSet.add(t.fixKey));
      newDblPaidTxs.forEach(t => revWdSet.add(t.fixKey));

      // Rebuild creatorMilestones safely: NEVER downgrade claimed or expired statuses
      const existingCm = (uData.creatorMilestones && typeof uData.creatorMilestones === 'object')
        ? uData.creatorMilestones
        : {};
      const existingMs = (existingCm.milestones && typeof existingCm.milestones === 'object')
        ? existingCm.milestones
        : {};
      const storyDates = Array.isArray(existingCm.storyDates)
        ? Array.from(new Set(existingCm.storyDates.filter(d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)))).sort()
        : [];
      const activeStreak = calcStreak(storyDates, nowMs);
      const maxStreak = Math.max(toNum(existingCm.maxStoryStreak, 0), activeStreak);

      const mergedMs = {};
      MILESTONES.forEach(def => {
        const cur = (existingMs[def.id] && typeof existingMs[def.id] === 'object') ? existingMs[def.id] : {};
        if (claimedSet.has(def.id) || cur.status === 'claimed') {
          claimedSet.add(def.id);
          mergedMs[def.id] = {
            status: 'claimed',
            completedAt: cur.completedAt ? toNum(cur.completedAt) : nowMs,
            expiresAt: cur.expiresAt ? toNum(cur.expiresAt) : null,
            claimedAt: cur.claimedAt ? toNum(cur.claimedAt) : nowMs,
            expiredAt: null
          };
        } else if (cur.status === 'expired') {
          mergedMs[def.id] = {
            status: 'expired',
            completedAt: cur.completedAt ? toNum(cur.completedAt) : null,
            expiresAt: cur.expiresAt ? toNum(cur.expiresAt) : null,
            claimedAt: null,
            expiredAt: cur.expiredAt ? toNum(cur.expiredAt) : nowMs
          };
        } else {
          const prog = def.category === 'reel' ? audit.realReels
            : (def.category === 'post' ? audit.realPosts : activeStreak);
          if (cur.status === 'claimable') {
            if (cur.expiresAt && nowMs >= toNum(cur.expiresAt)) {
              mergedMs[def.id] = {
                status: 'expired',
                completedAt: cur.completedAt ? toNum(cur.completedAt) : null,
                expiresAt: toNum(cur.expiresAt),
                claimedAt: null,
                expiredAt: nowMs
              };
            } else {
              mergedMs[def.id] = {
                status: 'claimable',
                completedAt: cur.completedAt ? toNum(cur.completedAt) : nowMs,
                expiresAt: cur.expiresAt ? toNum(cur.expiresAt) : (nowMs + EXPIRE_MS),
                claimedAt: null,
                expiredAt: null
              };
            }
          } else if (prog >= def.target) {
            mergedMs[def.id] = {
              status: 'claimable',
              completedAt: nowMs,
              expiresAt: nowMs + EXPIRE_MS,
              claimedAt: null,
              expiredAt: null
            };
          } else {
            mergedMs[def.id] = {
              status: 'locked',
              completedAt: null,
              expiresAt: null,
              claimedAt: null,
              expiredAt: null
            };
          }
        }
      });

      const nextCm = {
        initialized: true,
        totalPosts: audit.realPosts,
        totalReels: audit.realReels,
        storyDates,
        storyStreak: activeStreak,
        maxStoryStreak: maxStreak,
        lastStoryDate: storyDates[storyDates.length - 1] || existingCm.lastStoryDate || '',
        milestones: mergedMs,
        updatedAt: nowMs
      };

      const updatePayload = {
        postCount: audit.realPosts,
        reelCount: audit.realReels,
        claimedMilestoneIds: Array.from(claimedSet),
        reversedDuplicateTxIds: Array.from(revDupSet),
        reversedWithdrawFixIds: Array.from(revWdSet),
        creatorMilestones: nextCm,
        milestoneAuditV2At: nowMs
      };
      if (totalDeduct > 0 || spdRefund > 0) {
        updatePayload.walletBalance = newBalance;
        if (unrecoveredShortfall > 0) {
          updatePayload.duplicateRecoveryShortfall = toNum(uData.duplicateRecoveryShortfall, 0) + unrecoveredShortfall;
        }
      }

      transaction.update(userRef, updatePayload);
      return {
        changed: true,
        oldBalance,
        newBalance,
        msDeduct,
        refDeduct,
        paid2Deduct,
        spdRefund,
        unrecoveredShortfall,
        newDupMsTxs,
        newDblSpdTxs,
        nextCm,
        claimedIds: Array.from(claimedSet)
      };
    });

    if (!txOutcome.changed) return txOutcome;

    // Best-effort mark duplicate tx docs & cancel duplicate unpaid withdraw_requests
    for (const dtx of txOutcome.newDupMsTxs || []) {
      updateDoc(doc(db, `users/${uid}/transactions`, dtx.id), {
        duplicateReversed: true,
        reversedAt: nowMs
      }).catch(() => {});
    }
    for (const spd of txOutcome.newDblSpdTxs || []) {
      if (spd.wdId) {
        updateDoc(doc(db, 'withdraw_requests', spd.wdId), {
          status: 'Rejected',
          duplicateCancelled: true,
          resolvedAt: nowMs,
          updatedAt: nowMs
        }).catch(() => {});
      }
      if (spd.txId) {
        updateDoc(doc(db, `users/${uid}/transactions`, spd.txId), {
          status: 'Rejected'
        }).catch(() => {});
      }
    }

    // Write transparent audit adjustment logs in user's wallet history
    if (txOutcome.msDeduct > 0) {
      await addDoc(collection(db, `users/${uid}/transactions`), {
        title: 'Duplicate Milestone Reward Reversed',
        amount: txOutcome.msDeduct,
        type: 'spend',
        status: 'Paid',
        isDuplicateAdjustment: true,
        timestamp: nowMs
      }).catch(() => {});
    }
    if (txOutcome.refDeduct > 0) {
      await addDoc(collection(db, `users/${uid}/transactions`), {
        title: 'Duplicate Withdrawal Refund Reversed',
        amount: txOutcome.refDeduct,
        type: 'spend',
        status: 'Paid',
        isDuplicateAdjustment: true,
        timestamp: nowMs + 1
      }).catch(() => {});
    }
    if (txOutcome.paid2Deduct > 0) {
      await addDoc(collection(db, `users/${uid}/transactions`), {
        title: 'Duplicate Paid Withdrawal Adjustment',
        amount: txOutcome.paid2Deduct,
        type: 'spend',
        status: 'Paid',
        isDuplicateAdjustment: true,
        timestamp: nowMs + 2
      }).catch(() => {});
    }
    if (txOutcome.spdRefund > 0) {
      await addDoc(collection(db, `users/${uid}/transactions`), {
        title: 'Single Refund: Duplicate Withdrawal Deduction',
        amount: txOutcome.spdRefund,
        type: 'earn',
        status: 'Paid',
        isDuplicateAdjustment: true,
        timestamp: nowMs + 3
      }).catch(() => {});
    }

    if (auth.currentUser && auth.currentUser.uid === uid && typeof window.vbSyncWalletBalance === 'function') {
      window.vbSyncWalletBalance(txOutcome.newBalance);
    }
    return txOutcome;
  }

  /* =========================================================
     SAFE ONE-TIME CREATOR MILESTONES ENGINE (OVERRIDES app.js)
     ========================================================= */
  let safeCmState = null;
  let safeClaimedSet = new Set();
  let safeFilter = 'all';
  let safeTicker = null;
  let loadInflight = null;
  const claimingIds = new Set();

  function getProgress(state, def, activeStreak) {
    if (def.category === 'reel') return toNum(state.totalReels, 0);
    if (def.category === 'post') return toNum(state.totalPosts, 0);
    return toNum(activeStreak, 0);
  }

  window.vbGetCurrentStoryStreak = () => {
    if (safeCmState) return calcStreak(safeCmState.storyDates, Date.now());
    const u = (window.allUsers || []).find(x => (x.uid || x.id) === auth.currentUser?.uid);
    return calcStreak(u?.creatorMilestones?.storyDates || [], Date.now());
  };

  function renderSafeMilestonesUI() {
    const listEl = document.getElementById('vb-cm-list');
    if (!listEl) return;
    if (!safeCmState) {
      listEl.innerHTML = '<div class="spinner" style="margin:18px auto;"></div>';
      return;
    }

    const nowMs = Date.now();
    const activeStreak = calcStreak(safeCmState.storyDates, nowMs);

    const anyReady = MILESTONES.some(def => {
      if (safeClaimedSet.has(def.id)) return false;
      const m = safeCmState.milestones[def.id];
      return m && m.status === 'claimable' && (!m.expiresAt || nowMs < m.expiresAt);
    });
    window._vbCreatorMilestoneReady = anyReady;
    if (typeof window.vbUpdateTopMissionDot === 'function') window.vbUpdateTopMissionDot();
    if (typeof window.vbRefreshWalletEligibilityUI === 'function') window.vbRefreshWalletEligibilityUI();

    const cats = safeFilter === 'all' ? ['reel', 'story', 'post'] : [safeFilter];
    let htmlOut = '';

    cats.forEach(cat => {
      const meta = CATEGORY_META[cat];
      const defs = MILESTONES.filter(x => x.category === cat);
      const claimedCount = defs.filter(d => safeClaimedSet.has(d.id) || safeCmState.milestones[d.id]?.status === 'claimed').length;
      htmlOut += `<div class="vb-cm-section-label"><span>${meta.label}</span><span>${claimedCount}/${defs.length} Claimed</span></div>`;

      defs.forEach(def => {
        const rawM = safeCmState.milestones[def.id] || { status: 'locked' };
        const isPermanentlyClaimed = safeClaimedSet.has(def.id) || rawM.status === 'claimed';
        const status = isPermanentlyClaimed ? 'claimed' : rawM.status;
        const curRaw = getProgress(safeCmState, def, activeStreak);
        const curDisp = Math.min(curRaw, def.target);
        const pct = Math.min(100, Math.round((curDisp / def.target) * 100));
        const remMs = toNum(rawM.expiresAt, 0) - nowMs;

        let cardCls = 'vb-cm-item', footLeft = '', actionBtn = '';
        if (status === 'claimed') {
          cardCls += ' is-claimed';
          const dt = rawM.claimedAt ? new Date(rawM.claimedAt).toLocaleDateString('en-US') : '';
          footLeft = `<span class="vb-cm-countdown" style="color:#059669;"><i class="fa-solid fa-circle-check"></i> Claimed (One-Time Lock)${dt ? ' • ' + dt : ''}</span>`;
          actionBtn = `<button type="button" class="vb-cm-claim-btn claimed" disabled><i class="fa-solid fa-check"></i> Claimed</button>`;
        } else if (status === 'expired' || (status === 'claimable' && remMs <= 0)) {
          cardCls += ' is-expired';
          footLeft = `<span class="vb-cm-countdown" style="color:#64748b;"><i class="fa-solid fa-hourglass-end"></i> 24h expired • No longer available</span>`;
          actionBtn = `<button type="button" class="vb-cm-claim-btn expired" disabled><i class="fa-solid fa-ban"></i> Expired</button>`;
        } else if (status === 'claimable') {
          cardCls += ' is-ready';
          const isUrgent = remMs < 3 * 3600 * 1000;
          const busy = claimingIds.has(def.id);
          footLeft = `<span class="vb-cm-countdown ${isUrgent ? 'urgent' : ''}" data-exp-ms="${rawM.expiresAt}"><i class="fa-solid fa-clock"></i> <span class="vb-cm-timer-txt">${fmtRem(remMs)}</span> left</span>`;
          actionBtn = `<button type="button" class="vb-cm-claim-btn ready" ${busy ? 'disabled' : ''} onclick="window.vbClaimCreatorMilestone('${def.id}')"><i class="fa-solid ${busy ? 'fa-spinner fa-spin' : 'fa-gift'}"></i> ${busy ? 'Claiming...' : 'Claim ₹' + def.rupees}</button>`;
        } else {
          const left = Math.max(0, def.target - curRaw);
          footLeft = `<span class="vb-cm-countdown" style="color:#7d715c;"><i class="fa-regular fa-flag"></i> ${left} more ${meta.unit} needed</span>`;
          actionBtn = `<button type="button" class="vb-cm-claim-btn in-progress" disabled>${pct}%</button>`;
        }

        htmlOut += `
          <div class="${cardCls}" data-cm-id="${def.id}">
            <div class="vb-cm-item-top">
              <div class="vb-cm-ico ${def.category}"><i class="fa-solid ${def.icon}"></i></div>
              <div class="vb-cm-info">
                <div class="vb-cm-name">${def.title}</div>
                <div class="vb-cm-prog-text">${curDisp} / ${def.target} ${meta.unit} • One-Time</div>
              </div>
              <div class="vb-cm-reward">
                <div class="rs">₹${def.rupees}</div>
                <div class="cn">${def.coins.toLocaleString()} 🪙</div>
              </div>
            </div>
            <div class="vb-cm-bar"><div class="vb-cm-fill" style="width:${status !== 'locked' ? 100 : pct}%"></div></div>
            <div class="vb-cm-foot">${footLeft}${actionBtn}</div>
          </div>`;
      });
    });

    listEl.innerHTML = htmlOut;
  }

  window.vbSetMilestoneFilter = (f, btn) => {
    safeFilter = f || 'all';
    document.querySelectorAll('.vb-cm-filter-btn').forEach(b => b.classList.toggle('active', b === btn));
    renderSafeMilestonesUI();
  };

  window.vbStopMilestoneTicker = () => {
    if (safeTicker) { clearInterval(safeTicker); safeTicker = null; }
  };

  window.vbStartMilestoneTicker = () => {
    window.vbStopMilestoneTicker();
    safeTicker = setInterval(() => {
      if (document.hidden || !safeCmState) return;
      if (!document.getElementById('ultra-wallet-page')?.classList.contains('show')) return;
      const nowMs = Date.now();
      const newlyExpired = [];
      MILESTONES.forEach(def => {
        if (safeClaimedSet.has(def.id)) return;
        const m = safeCmState.milestones[def.id];
        if (m && m.status === 'claimable' && m.expiresAt && nowMs >= m.expiresAt) {
          m.status = 'expired';
          m.expiredAt = nowMs;
          newlyExpired.push(def.id);
        }
      });
      if (newlyExpired.length > 0 && auth.currentUser) {
        // Dot-notation ONLY — never overwrite other milestones!
        const patch = { 'creatorMilestones.updatedAt': nowMs };
        newlyExpired.forEach(id => {
          patch[`creatorMilestones.milestones.${id}.status`] = 'expired';
          patch[`creatorMilestones.milestones.${id}.expiredAt`] = nowMs;
        });
        updateDoc(doc(db, 'users', auth.currentUser.uid), patch).catch(() => {});
        renderSafeMilestonesUI();
        return;
      }
      document.querySelectorAll('#vb-cm-list .vb-cm-countdown[data-exp-ms]').forEach(el => {
        const rem = toNum(el.getAttribute('data-exp-ms'), 0) - nowMs;
        const sp = el.querySelector('.vb-cm-timer-txt');
        if (sp) sp.textContent = fmtRem(rem);
        el.classList.toggle('urgent', rem < 3 * 3600 * 1000);
      });
    }, 1000);
  };

  // Safe Loader: Always reads fresh Firestore data + full history + real posts/reels + auto-reconciles duplicates once
  window.vbLoadCreatorMilestones = async (forceFullSync = false) => {
    const user = auth.currentUser;
    if (!user) return;
    if (loadInflight && !forceFullSync) return loadInflight;

    loadInflight = (async () => {
      try {
        const [uSnap, txSnap, pSnap, rSnap, wdSnap] = await Promise.all([
          getDoc(doc(db, 'users', user.uid)),
          getDocs(collection(db, `users/${user.uid}/transactions`)),
          getDocs(query(collection(db, 'posts'), where('uid', '==', user.uid))),
          getDocs(query(collection(db, 'reels'), where('uid', '==', user.uid))),
          getDocs(query(collection(db, 'withdraw_requests'), where('uid', '==', user.uid)))
        ]);

        const uData = uSnap.exists() ? (uSnap.data() || {}) : {};
        const txDocs = txSnap.docs.map(d => ({ id: d.id, ...d.data() }));
        const wdDocs = wdSnap.docs.map(d => ({ id: d.id, ...d.data() }));
        const realPosts = pSnap.size;
        const realReels = rSnap.size;

        const audit = analyzeUserAudit(user.uid, uData, txDocs, realPosts, realReels, wdDocs);

        if (audit.hasAnyAction) {
          const fixRes = await applyUserAuditFix(audit, { deductDoublePaid: false });
          if (fixRes.changed && fixRes.nextCm) {
            safeCmState = fixRes.nextCm;
            safeClaimedSet = new Set(fixRes.claimedIds);
            if (fixRes.msDeduct > 0 && window.showToast) {
              window.showToast(`ℹ️ Duplicate milestone coins adjusted (-${fixRes.msDeduct.toLocaleString()} 🪙).`);
            }
            if (fixRes.spdRefund > 0 && window.showToast) {
              window.showToast(`✅ Duplicate withdrawal refunded (+${fixRes.spdRefund.toLocaleString()} 🪙).`);
            }
          }
        } else {
          // Build clean read-only local view from live server doc
          safeClaimedSet = new Set(audit.claimedIds);
          const cm = uData.creatorMilestones || {};
          const ms = {};
          MILESTONES.forEach(def => {
            const m = (cm.milestones && cm.milestones[def.id]) ? { ...cm.milestones[def.id] } : { status: 'locked' };
            if (safeClaimedSet.has(def.id)) m.status = 'claimed';
            ms[def.id] = m;
          });
          safeCmState = {
            initialized: true,
            totalPosts: realPosts,
            totalReels: realReels,
            storyDates: Array.isArray(cm.storyDates) ? cm.storyDates : [],
            storyStreak: calcStreak(cm.storyDates || []),
            maxStoryStreak: toNum(cm.maxStoryStreak, 0),
            lastStoryDate: cm.lastStoryDate || '',
            milestones: ms,
            updatedAt: toNum(cm.updatedAt, Date.now())
          };
        }

        // Sync local profile user cache so stat-posts reflects real count
        const localMe = (window.allUsers || []).find(u => (u.uid || u.id) === user.uid);
        if (localMe) {
          localMe.postCount = realPosts;
          localMe.reelCount = realReels;
          localMe.creatorMilestones = safeCmState;
          localMe.claimedMilestoneIds = Array.from(safeClaimedSet);
        }
        renderSafeMilestonesUI();
      } catch (e) {
        console.warn('Safe milestone load error:', e);
        const listEl = document.getElementById('vb-cm-list');
        if (listEl && !safeCmState) {
          listEl.innerHTML = '<p style="text-align:center;color:#ef4444;font-size:12px;padding:16px;">Could not load missions. Check connection.</p>';
        }
      } finally {
        loadInflight = null;
      }
    })();

    return loadInflight;
  };

  // Safe Milestone Progress Recorder (Atomic Transaction — NEVER wipes claimed milestones!)
  window.vbRecordCreatorMilestone = async (type) => {
    const user = auth.currentUser;
    if (!user || !['post', 'reel', 'story'].includes(type)) return;
    const nowMs = Date.now();
    const todayKey = dateKeyOffset(0, nowMs);

    if (typeof window.vbAwardActivityXp === 'function') {
      if (type === 'post') window.vbAwardActivityXp(15, 'Post Upload');
      else if (type === 'reel') window.vbAwardActivityXp(20, 'Reel Upload');
      else if (type === 'story') window.vbAwardActivityXp(10, 'Story Upload');
    }

    try {
      const userRef = doc(db, 'users', user.uid);
      const res = await runTransaction(db, async (transaction) => {
        const snap = await transaction.get(userRef);
        if (!snap.exists()) return null;
        const uData = snap.data() || {};
        const cm = (uData.creatorMilestones && typeof uData.creatorMilestones === 'object') ? uData.creatorMilestones : {};
        const existingMs = (cm.milestones && typeof cm.milestones === 'object') ? cm.milestones : {};
        const claimedSet = new Set(Array.isArray(uData.claimedMilestoneIds) ? uData.claimedMilestoneIds : []);

        let totalPosts = toNum(cm.totalPosts, toNum(uData.postCount, 0));
        let totalReels = toNum(cm.totalReels, toNum(uData.reelCount, 0));
        const sSet = new Set(Array.isArray(cm.storyDates) ? cm.storyDates.filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)) : []);

        if (type === 'post') totalPosts += 1;
        else if (type === 'reel') totalReels += 1;
        else if (type === 'story') sSet.add(todayKey);

        const storyDates = Array.from(sSet).sort().slice(-120);
        const activeStreak = calcStreak(storyDates, nowMs);
        const maxStoryStreak = Math.max(toNum(cm.maxStoryStreak, 0), activeStreak);

        const patch = {
          'creatorMilestones.initialized': true,
          'creatorMilestones.totalPosts': totalPosts,
          'creatorMilestones.totalReels': totalReels,
          'creatorMilestones.storyDates': storyDates,
          'creatorMilestones.storyStreak': activeStreak,
          'creatorMilestones.maxStoryStreak': maxStoryStreak,
          'creatorMilestones.lastStoryDate': storyDates[storyDates.length - 1] || cm.lastStoryDate || '',
          'creatorMilestones.updatedAt': nowMs
        };
        if (type === 'post') patch.postCount = totalPosts;
        if (type === 'reel') patch.reelCount = totalReels;

        const mergedMs = {};
        const newlyCompleted = [];
        MILESTONES.forEach(def => {
          const cur = (existingMs[def.id] && typeof existingMs[def.id] === 'object') ? { ...existingMs[def.id] } : { status: 'locked' };
          if (claimedSet.has(def.id) || cur.status === 'claimed') {
            cur.status = 'claimed';
            mergedMs[def.id] = cur;
            return;
          }
          if (cur.status === 'expired') {
            mergedMs[def.id] = cur;
            return;
          }
          if (cur.status === 'claimable') {
            if (cur.expiresAt && nowMs >= toNum(cur.expiresAt)) {
              cur.status = 'expired';
              cur.expiredAt = nowMs;
              patch[`creatorMilestones.milestones.${def.id}`] = cur;
            }
            mergedMs[def.id] = cur;
            return;
          }
          const prog = def.category === 'reel' ? totalReels : (def.category === 'post' ? totalPosts : activeStreak);
          if (prog >= def.target) {
            const nextM = { status: 'claimable', completedAt: nowMs, expiresAt: nowMs + EXPIRE_MS, claimedAt: null, expiredAt: null };
            patch[`creatorMilestones.milestones.${def.id}`] = nextM;
            mergedMs[def.id] = nextM;
            newlyCompleted.push(def);
          } else {
            mergedMs[def.id] = cur;
          }
        });

        transaction.update(userRef, patch);
        return {
          newlyCompleted,
          claimedSet,
          state: {
            initialized: true, totalPosts, totalReels, storyDates,
            storyStreak: activeStreak, maxStoryStreak,
            lastStoryDate: storyDates[storyDates.length - 1] || '',
            milestones: mergedMs, updatedAt: nowMs
          }
        };
      });

      if (res) {
        safeCmState = res.state;
        safeClaimedSet = res.claimedSet;
        renderSafeMilestonesUI();
        if (res.newlyCompleted.length > 0 && window.showToast) {
          const f = res.newlyCompleted[0];
          window.showToast(`🎉 Mission Complete (${f.title})! Open Wallet within 24h to claim ₹${f.rupees}!`);
        }
      }
    } catch (e) {
      console.warn('Safe record milestone failed:', e);
    }
  };

  // Safe Atomic One-Time Claim (Checks Transactions History + claimedMilestoneIds + runTransaction)
  async function executeMilestoneClaimAtomic(milestoneId) {
    const user = auth.currentUser;
    const def = MILESTONE_BY_ID.get(milestoneId);
    if (!user || !def) return;
    if (claimingIds.has(milestoneId)) return;

    claimingIds.add(milestoneId);
    renderSafeMilestonesUI();

    try {
      // Layer 1: Live History Verification (impossible to claim twice even if doc was ever touched)
      const histSnap = await getDocs(collection(db, `users/${user.uid}/transactions`));
      const alreadyInHistory = histSnap.docs.some(d => {
        const matched = identifyOneTimeMilestoneTx({ id: d.id, ...d.data() });
        return matched && matched.id === milestoneId;
      });

      const userRef = doc(db, 'users', user.uid);
      const nowMs = Date.now();

      // Layer 2: Atomic Firestore Transaction
      const txRes = await runTransaction(db, async (transaction) => {
        const snap = await transaction.get(userRef);
        if (!snap.exists()) throw new Error('USER_NOT_FOUND');
        const uData = snap.data() || {};
        const cm = (uData.creatorMilestones && typeof uData.creatorMilestones === 'object') ? uData.creatorMilestones : {};
        const existingMs = (cm.milestones && typeof cm.milestones === 'object') ? cm.milestones : {};
        const claimedArr = Array.isArray(uData.claimedMilestoneIds) ? [...uData.claimedMilestoneIds] : [];
        const m = existingMs[milestoneId] ? { ...existingMs[milestoneId] } : { status: 'locked' };

        if (alreadyInHistory || claimedArr.includes(milestoneId) || m.status === 'claimed') {
          // Ensure lock is permanently persisted even if missing before
          if (!claimedArr.includes(milestoneId)) claimedArr.push(milestoneId);
          transaction.update(userRef, {
            claimedMilestoneIds: claimedArr,
            [`creatorMilestones.milestones.${milestoneId}.status`]: 'claimed',
            [`creatorMilestones.milestones.${milestoneId}.claimedAt`]: m.claimedAt || nowMs,
            'creatorMilestones.updatedAt': nowMs
          });
          throw new Error('ALREADY_CLAIMED');
        }

        if (m.status === 'expired') throw new Error('EXPIRED');

        const activeStreak = calcStreak(cm.storyDates || [], nowMs);
        const prog = def.category === 'reel' ? toNum(cm.totalReels, 0)
          : (def.category === 'post' ? toNum(cm.totalPosts, 0) : activeStreak);

        if (prog < def.target && m.status !== 'claimable') throw new Error('NOT_COMPLETED');

        if (m.expiresAt && nowMs >= toNum(m.expiresAt)) {
          transaction.update(userRef, {
            [`creatorMilestones.milestones.${milestoneId}.status`]: 'expired',
            [`creatorMilestones.milestones.${milestoneId}.expiredAt`]: nowMs,
            'creatorMilestones.updatedAt': nowMs
          });
          return { expired: true };
        }

        const nextClaimed = Array.from(new Set([...claimedArr, milestoneId]));
        const newBalance = toNum(uData.walletBalance, 0) + def.coins;
        const lockedMilestone = {
          status: 'claimed',
          completedAt: m.completedAt ? toNum(m.completedAt) : nowMs,
          expiresAt: m.expiresAt ? toNum(m.expiresAt) : (nowMs + EXPIRE_MS),
          claimedAt: nowMs,
          expiredAt: null
        };

        transaction.update(userRef, {
          walletBalance: newBalance,
          claimedMilestoneIds: nextClaimed,
          [`creatorMilestones.milestones.${milestoneId}`]: lockedMilestone,
          'creatorMilestones.updatedAt': nowMs
        });

        return { expired: false, newBalance, lockedMilestone, nextClaimed, nowMs };
      });

      if (txRes.expired) {
        if (safeCmState?.milestones?.[milestoneId]) {
          safeCmState.milestones[milestoneId].status = 'expired';
        }
        window.showToast && window.showToast('⌛ 24-hour claim window expired for this reward.');
      } else {
        safeClaimedSet = new Set(txRes.nextClaimed);
        if (safeCmState) {
          safeCmState.milestones[milestoneId] = txRes.lockedMilestone;
        }
        if (typeof window.vbSyncWalletBalance === 'function') {
          window.vbSyncWalletBalance(txRes.newBalance);
        }
        await addDoc(collection(db, `users/${user.uid}/transactions`), {
          title: `Milestone Reward: ${def.labelEn} (₹${def.rupees})`,
          milestoneId: def.id,
          amount: def.coins,
          type: 'earn',
          status: 'Paid',
          timestamp: txRes.nowMs
        }).catch(() => {});
        window.showToast && window.showToast(`🎉 Claimed ₹${def.rupees} (${def.coins.toLocaleString()} Coins)!`);
      }
    } catch (e) {
      const msg = String(e?.message || '');
      if (msg === 'ALREADY_CLAIMED') {
        safeClaimedSet.add(milestoneId);
        if (safeCmState?.milestones?.[milestoneId]) {
          safeCmState.milestones[milestoneId].status = 'claimed';
        }
        window.showToast && window.showToast('✅ This one-time reward was already claimed.');
      } else if (msg === 'EXPIRED') {
        window.showToast && window.showToast('⌛ 24-hour claim window expired.');
      } else if (msg === 'NOT_COMPLETED') {
        window.showToast && window.showToast('Complete this milestone first to claim.');
      } else {
        console.error('Milestone claim error:', e);
        window.showToast && window.showToast('Could not claim reward. Check internet & try again.');
      }
    } finally {
      claimingIds.delete(milestoneId);
      renderSafeMilestonesUI();
    }
  }

  let adClaimPendingMs = null;
  window.vbClaimCreatorMilestone = (milestoneId) => {
    const def = MILESTONE_BY_ID.get(milestoneId);
    if (!def || !auth.currentUser) return;
    if (!navigator.onLine) {
      return window.showToast && window.showToast('Please connect to the internet to claim rewards.');
    }
    if (safeClaimedSet.has(milestoneId) || safeCmState?.milestones?.[milestoneId]?.status === 'claimed') {
      return window.showToast && window.showToast('✅ Already claimed once.');
    }
    if (claimingIds.has(milestoneId) || adClaimPendingMs === milestoneId) return;

    if (typeof window.vbRequestAdClaim === 'function') {
      adClaimPendingMs = milestoneId;
      let ran = false;
      window.vbRequestAdClaim({
        kind: 'milestone_safe',
        id: milestoneId,
        onComplete: async () => {
          if (ran) return;
          ran = true;
          adClaimPendingMs = null;
          await executeMilestoneClaimAtomic(milestoneId);
        }
      });
      setTimeout(() => { if (adClaimPendingMs === milestoneId) adClaimPendingMs = null; }, 22000);
    } else {
      executeMilestoneClaimAtomic(milestoneId);
    }
  };

  /* =========================================================
     ATOMIC WITHDRAWAL SUBMIT & ATOMIC ADMIN RESOLVE
     (Prevents Double Deduction & Double Refund Forever)
     ========================================================= */
  let withdrawSubmitting = false;

  function bindSafeWithdrawForm() {
    const oldForm = document.getElementById('withdraw-kyc-form');
    if (!oldForm || oldForm.dataset.vbSafeWd === '1') return;
    const newForm = oldForm.cloneNode(true);
    newForm.dataset.vbSafeWd = '1';
    oldForm.parentNode.replaceChild(newForm, oldForm);

    newForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const user = auth.currentUser;
      if (!user || withdrawSubmitting) return;

      const fullName = document.getElementById('withdraw-fullname')?.value.trim() || '';
      const upiId = document.getElementById('withdraw-upi')?.value.trim() || '';
      const amountINR = parseFloat(document.getElementById('withdraw-amount')?.value || '0');

      if (!fullName) return window.showToast('Please enter your full name.');
      if (!upiId || !upiId.includes('@') || upiId.length < 5) return window.showToast('Please enter a valid UPI ID (e.g. name@upi).');
      if (!isFinite(amountINR) || amountINR <= 0) return window.showToast('Please enter a valid withdrawal amount.');

      const streak = window.vbGetCurrentStoryStreak();
      if (!window.vbBypassStreakForWithdraw && streak < WITHDRAW_REQUIRED_STREAK) {
        return window.showToast(`15-day Story Streak required to withdraw (${streak}/15 days).`);
      }

      const lvl = typeof window.vbGetUserLevelInfo === 'function'
        ? window.vbGetUserLevelInfo(user.uid)
        : { level: 1, minWithdraw: 5, maxWithdraw: 100 };
      if (amountINR < lvl.minWithdraw) return window.showToast(`Level ${lvl.level} minimum withdrawal is ₹${lvl.minWithdraw}.`);
      if (lvl.maxWithdraw !== Infinity && amountINR > lvl.maxWithdraw) return window.showToast(`Level ${lvl.level} max withdrawal is ₹${lvl.maxWithdraw}.`);

      withdrawSubmitting = true;
      const submitBtn = newForm.querySelector('button[type="submit"]');
      if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Submitting...'; }

      try {
        const existingSnap = await getDocs(query(collection(db, 'withdraw_requests'), where('uid', '==', user.uid)));
        const activeExists = existingSnap.docs.some(d => ['Pending', 'Processing', 'In Progress'].includes(d.data()?.status || 'Pending'));
        if (activeExists) throw new Error('ACTIVE_REQUEST');

        const requestedCoins = Math.round(amountINR * 100);
        const feeINR = Number((amountINR * WITHDRAW_FEE_PERCENT / 100).toFixed(2));
        const netAmountINR = Number((amountINR - feeINR).toFixed(2));
        const nowMs = Date.now();
        const userRef = doc(db, 'users', user.uid);

        // Atomic balance check + lock + deduction inside Firestore transaction
        const newWallet = await runTransaction(db, async (transaction) => {
          const uSnap = await transaction.get(userRef);
          if (!uSnap.exists()) throw new Error('USER_NOT_FOUND');
          const ud = uSnap.data() || {};
          if (ud.activeWithdrawLockAt && (nowMs - toNum(ud.activeWithdrawLockAt, 0)) < 15000) {
            throw new Error('ACTIVE_REQUEST');
          }
          const freshCoins = toNum(ud.walletBalance, 0);
          if (requestedCoins > freshCoins) throw new Error('INSUFFICIENT_BALANCE');
          const nextBal = Math.max(0, freshCoins - requestedCoins);
          transaction.update(userRef, {
            walletBalance: nextBal,
            activeWithdrawLockAt: nowMs
          });
          return nextBal;
        });

        const txRef = await addDoc(collection(db, `users/${user.uid}/transactions`), {
          title: `UPI Withdrawal (Net ₹${netAmountINR.toFixed(2)} after 10% fee)`,
          amount: requestedCoins,
          type: 'spend',
          status: 'Pending',
          upiId,
          grossAmountINR: amountINR.toFixed(2),
          feeINR: feeINR.toFixed(2),
          netAmountINR: netAmountINR.toFixed(2),
          timestamp: nowMs
        });

        await addDoc(collection(db, 'withdraw_requests'), {
          uid: user.uid,
          fullName,
          upiId,
          userLevel: lvl.level,
          amountCoins: requestedCoins,
          grossAmountINR: amountINR.toFixed(2),
          feePercent: WITHDRAW_FEE_PERCENT,
          feeINR: feeINR.toFixed(2),
          netAmountINR: netAmountINR.toFixed(2),
          amountINR: netAmountINR.toFixed(2),
          feeReason: 'Platform transparency & server maintenance costs',
          status: 'Pending',
          transactionId: txRef.id,
          timestamp: nowMs,
          updatedAt: nowMs
        });

        if (typeof window.vbSyncWalletBalance === 'function') window.vbSyncWalletBalance(newWallet);
        document.getElementById('withdraw-kyc-modal')?.classList.add('hidden');
        document.getElementById('withdraw-success-modal')?.classList.remove('hidden');
        newForm.reset();
        if (typeof window.switchUwTab === 'function') window.switchUwTab('history');
        setTimeout(() => document.getElementById('withdraw-success-modal')?.classList.add('hidden'), 3000);
        window.showToast('✅ Withdrawal request submitted!');
      } catch (err) {
        if (err.message === 'ACTIVE_REQUEST') window.showToast('You already have an unpaid withdrawal. Wait until it is Paid.');
        else if (err.message === 'INSUFFICIENT_BALANCE') window.showToast('Insufficient wallet balance for this amount.');
        else { console.error(err); window.showToast('Failed to submit withdrawal. Please try again.'); }
      } finally {
        withdrawSubmitting = false;
        if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = 'Submit Withdrawal Request'; }
      }
    });
  }

  // Atomic Admin resolveWithdrawal (prevents double-refund on double click!)
  const resolvingWdIds = new Set();
  window.resolveWithdrawal = async (requestId, data, newStatus) => {
    if (!requestId || resolvingWdIds.has(requestId)) return;
    resolvingWdIds.add(requestId);
    try {
      const requestRef = doc(db, 'withdraw_requests', requestId);
      const userRef = doc(db, 'users', data.uid);
      const nowMs = Date.now();

      const result = await runTransaction(db, async (transaction) => {
        const reqSnap = await transaction.get(requestRef);
        if (!reqSnap.exists()) throw new Error('NOT_FOUND');
        const curSt = normalizeWdStatus(reqSnap.data()?.status);
        if (curSt === 'Paid' || curSt === 'Rejected') throw new Error('ALREADY_FINALIZED');

        const reqUpdate = { status: newStatus, updatedAt: nowMs };
        if (newStatus === 'Paid' || newStatus === 'Rejected') reqUpdate.resolvedAt = nowMs;

        if (newStatus === 'Rejected') {
          const uSnap = await transaction.get(userRef);
          if (uSnap.exists()) {
            const refundCoins = toNum(data.amountCoins, 0);
            const nextBal = toNum(uSnap.data()?.walletBalance, 0) + refundCoins;
            transaction.update(userRef, { walletBalance: nextBal });
          }
          reqUpdate.refundedAt = nowMs;
        }
        transaction.update(requestRef, reqUpdate);
        return { refundCoins: toNum(data.amountCoins, 0) };
      });

      if (data.transactionId) {
        await updateDoc(doc(db, `users/${data.uid}/transactions`, data.transactionId), { status: newStatus }).catch(() => {});
      }
      if (newStatus === 'Rejected') {
        await addDoc(collection(db, `users/${data.uid}/transactions`), {
          title: 'Withdrawal Refund',
          amount: result.refundCoins,
          type: 'earn',
          status: 'Rejected',
          withdrawRequestId: requestId,
          timestamp: nowMs
        }).catch(() => {});
      }
      window.showToast(
        newStatus === 'Processing' ? 'Status updated to Processing (Live).'
        : newStatus === 'Paid' ? 'Withdrawal marked as Paid!'
        : 'Withdrawal rejected and coins refunded safely.'
      );
      if (typeof window.loadAdminWithdrawals === 'function') window.loadAdminWithdrawals();
    } catch (e) {
      if (e.message === 'ALREADY_FINALIZED') {
        window.showToast('This request is already finalized.');
        if (typeof window.loadAdminWithdrawals === 'function') window.loadAdminWithdrawals();
      } else {
        console.error(e);
        window.showToast('Could not update withdrawal status.');
      }
    } finally {
      resolvingWdIds.delete(requestId);
    }
  };

  /* =========================================================
     ADMIN PANEL TAB: 🛡️ MILESTONE & WALLET AUDIT (PREVIEW + FIX)
     ========================================================= */
  let lastScannedAudits = [];

  function renderAdminAuditResults(audits) {
    const out = document.getElementById('vb-admin-audit-results');
    if (!out) return;

    const totalUsers = audits.length;
    const msDupUsers = audits.filter(a => a.duplicateMilestoneCoins > 0);
    const totalMsDupCoins = msDupUsers.reduce((s, a) => s + a.duplicateMilestoneCoins, 0);
    const wdIssueUsers = audits.filter(a => a.duplicateRefundCoins > 0 || a.doubleSpendRefundCoins > 0 || a.doublePaidWithdraws.length > 0);
    const countMismatchUsers = audits.filter(a => a.needsCountSync);
    const actionable = audits.filter(a => a.hasAnyAction || a.doublePaidWithdraws.length > 0);

    let html = `
      <div class="vb-admin-card" style="background:#fffdf5;border-color:#d4af37;">
        <div style="font-weight:800;font-size:14px;color:#1c1710;margin-bottom:8px;">
          📊 Audit Summary (${totalUsers} Users Scanned)
        </div>
        <div style="font-size:12px;line-height:1.7;color:#475569;">
          <div>• Duplicate Milestone Claims: <b style="color:#dc2626;">${msDupUsers.length} users (${totalMsDupCoins.toLocaleString()} Coins)</b></div>
          <div>• Double Withdrawal / Refund Issues: <b style="color:#b45309;">${wdIssueUsers.length} users</b></div>
          <div>• Post / Reel Count Sync Needed: <b style="color:#2563eb;">${countMismatchUsers.length} users</b></div>
        </div>
        ${actionable.length > 0 ? `
          <button type="button" class="publish-btn" style="margin-top:12px;" onclick="window.vbAdminFixAllAuditedUsers()">
            <i class="fa-solid fa-wand-magic-sparkles"></i> Fix All ${actionable.filter(a => a.hasAnyAction).length} Affected Users Safely
          </button>` : `<div style="margin-top:10px;color:#059669;font-weight:700;font-size:12.5px;">✅ All users are clean, locked &amp; synced!</div>`}
      </div>`;

    actionable.forEach((a, idx) => {
      const msRows = a.duplicateMilestoneBreakdown.map(m =>
        `<div style="font-size:11.5px;color:#b91c1c;">• <b>${esc(m.title)}</b> claimed ${m.totalClaims}x → Deduct ${m.extraCount}x (<b>-${m.deductCoins.toLocaleString()} 🪙</b>)</div>`
      ).join('');

      const wdRefundDeductRow = a.duplicateRefundCoins > 0
        ? `<div style="font-size:11.5px;color:#b91c1c;">• Duplicate Withdrawal Refund (${a.duplicateRefundTxs.length}x) → Deduct <b>-${a.duplicateRefundCoins.toLocaleString()} 🪙</b></div>`
        : '';

      const wdSpendRefundRow = a.doubleSpendRefundCoins > 0
        ? `<div style="font-size:11.5px;color:#059669;">• Double Withdrawal Deduction (${a.doubleSpendToRefund.length}x) → Refund Single <b>+${a.doubleSpendRefundCoins.toLocaleString()} 🪙</b></div>`
        : '';

      const wdPaid2Row = a.doublePaidWithdraws.length > 0
        ? `<div style="font-size:11.5px;color:#9a3412;background:#ffedd5;padding:6px 8px;border-radius:8px;margin-top:5px;">
             ⚠️ <b>Double PAID Withdrawal Found (${a.doublePaidWithdraws.length}x):</b>
             Single extra amount = <b>${a.doublePaidWithdraws.reduce((s, x) => s + x.amountCoins, 0).toLocaleString()} 🪙</b>.
             <button type="button" style="display:block;margin-top:6px;padding:6px 10px;border:none;border-radius:8px;background:#dc2626;color:#fff;font-size:11px;font-weight:700;cursor:pointer;" onclick="window.vbAdminFixSingleUser(${idx}, true)">
               Deduct Single Double-Paid Amount from Wallet
             </button>
           </div>`
        : '';

      html += `
        <div class="vb-admin-card" id="vb-audit-card-${esc(a.uid)}">
          <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px;">
            <img src="${esc(a.avatar)}" style="width:40px;height:40px;border-radius:50%;object-fit:cover;">
            <div style="flex:1;min-width:0;">
              <div style="font-weight:800;font-size:13.5px;color:#0f172a;">${esc(a.name)}</div>
              <div style="font-size:11px;color:#64748b;">Wallet: <b>${a.currentBalance.toLocaleString()} 🪙 (₹${(a.currentBalance / 100).toFixed(2)})</b></div>
            </div>
          </div>
          <div style="font-size:11.5px;color:#334155;background:#f8fafc;padding:7px 10px;border-radius:10px;margin-bottom:8px;">
            Real Posts: <b>${a.realPosts}</b> (stored: ${a.storedCmPosts}) &nbsp;|&nbsp;
            Real Reels: <b>${a.realReels}</b> (stored: ${a.storedCmReels}) &nbsp;|&nbsp;
            Claimed Milestones Locked: <b>${a.claimedIds.length}</b>
          </div>
          ${msRows}
          ${wdRefundDeductRow}
          ${wdSpendRefundRow}
          ${wdPaid2Row}
          ${a.hasAnyAction ? `
            <button type="button" class="action-btn primary" style="width:100%;margin-top:10px;padding:9px;" onclick="window.vbAdminFixSingleUser(${idx}, false)">
              Apply Safe Fix (Lock + Sync${a.totalDeductCoins > 0 ? ' -' + a.totalDeductCoins + '🪙' : ''}${a.totalRefundCoins > 0 ? ' +' + a.totalRefundCoins + '🪙' : ''})
            </button>` : ''}
        </div>`;
    });

    out.innerHTML = html;
  }

  window.vbAdminScanAllUsersAudit = async () => {
    if (!isAdmin()) return window.showToast && window.showToast('Admin access required.');
    const out = document.getElementById('vb-admin-audit-results');
    if (out) out.innerHTML = '<div class="spinner" style="margin:24px auto;"></div><p style="text-align:center;font-size:12px;color:#64748b;">Scanning all users, posts, reels, transactions &amp; withdrawals...</p>';

    try {
      const [uSnap, pSnap, rSnap, wdSnap] = await Promise.all([
        getDocs(collection(db, 'users')),
        getDocs(collection(db, 'posts')),
        getDocs(collection(db, 'reels')),
        getDocs(collection(db, 'withdraw_requests'))
      ]);

      const postCountMap = new Map();
      pSnap.forEach(d => {
        const uid = d.data()?.uid;
        if (uid) postCountMap.set(uid, (postCountMap.get(uid) || 0) + 1);
      });

      const reelCountMap = new Map();
      rSnap.forEach(d => {
        const uid = d.data()?.uid;
        if (uid) reelCountMap.set(uid, (reelCountMap.get(uid) || 0) + 1);
      });

      const wdByUser = new Map();
      wdSnap.forEach(d => {
        const item = { id: d.id, ...d.data() };
        if (!item.uid) return;
        if (!wdByUser.has(item.uid)) wdByUser.set(item.uid, []);
        wdByUser.get(item.uid).push(item);
      });

      const audits = [];
      for (const uDoc of uSnap.docs) {
        const uData = uDoc.data() || {};
        if (uData.isDeleted) continue;
        const uid = uDoc.id;
        let txDocs = [];
        try {
          const txSnap = await getDocs(collection(db, `users/${uid}/transactions`));
          txDocs = txSnap.docs.map(d => ({ id: d.id, ...d.data() }));
        } catch (e) {}
        const audit = analyzeUserAudit(
          uid,
          uData,
          txDocs,
          postCountMap.get(uid) || 0,
          reelCountMap.get(uid) || 0,
          wdByUser.get(uid) || []
        );
        audits.push(audit);
      }

      // Sort users with duplicate coin issues to the top
      audits.sort((a, b) =>
        (b.duplicateMilestoneCoins + b.duplicateRefundCoins + b.doubleSpendRefundCoins) -
        (a.duplicateMilestoneCoins + a.duplicateRefundCoins + a.doubleSpendRefundCoins)
      );

      lastScannedAudits = audits;
      renderAdminAuditResults(audits);
    } catch (e) {
      console.error('Admin audit scan failed:', e);
      if (out) out.innerHTML = `<p style="text-align:center;color:#dc2626;padding:16px;">Scan failed: ${esc(e?.message || 'Check Firestore rules')}</p>`;
    }
  };

  window.vbAdminFixSingleUser = async (idx, deductDoublePaid = false) => {
    if (!isAdmin()) return;
    const audit = lastScannedAudits[idx];
    if (!audit) return;
    const msg = deductDoublePaid
      ? `Deduct single Double-Paid withdrawal & apply safe fixes for ${audit.name}?`
      : `Apply safe fix for ${audit.name}? (Deduct: ${audit.totalDeductCoins} 🪙, Refund: ${audit.totalRefundCoins} 🪙, Posts: ${audit.realPosts}, Reels: ${audit.realReels})`;
    window.openProConfirm(msg, async () => {
      document.getElementById('global-loader')?.classList.remove('hidden');
      try {
        await applyUserAuditFix(audit, { deductDoublePaid });
        window.showToast(`✅ Fixed ${audit.name} safely!`);
        await window.vbAdminScanAllUsersAudit();
      } catch (e) {
        console.error(e);
        window.showToast('❌ Fix failed. Check Firestore rules.');
      } finally {
        document.getElementById('global-loader')?.classList.add('hidden');
      }
    });
  };

  window.vbAdminFixAllAuditedUsers = () => {
    if (!isAdmin()) return;
    const targets = lastScannedAudits.filter(a => a.hasAnyAction);
    if (!targets.length) return window.showToast('No pending fixes.');
    window.openProConfirm(`Apply safe fixes to all ${targets.length} affected users?`, async () => {
      document.getElementById('global-loader')?.classList.remove('hidden');
      let done = 0;
      for (const a of targets) {
        try {
          await applyUserAuditFix(a, { deductDoublePaid: false });
          done++;
        } catch (e) {
          console.warn('Fix skipped for', a.uid, e);
        }
      }
      document.getElementById('global-loader')?.classList.add('hidden');
      window.showToast(`✅ Safely fixed ${done}/${targets.length} users!`);
      await window.vbAdminScanAllUsersAudit();
    });
  };

  function injectAdminAuditTab() {
    const tabs = document.querySelector('#admin-panel-page > div[style*="display:flex;flex-wrap:wrap;gap:10px"]');
    const panel = document.getElementById('admin-panel-page');
    if (!tabs || !panel || document.getElementById('btn-admin-audit')) return;

    const btn = document.createElement('button');
    btn.id = 'btn-admin-audit';
    btn.className = 'action-btn';
    btn.innerHTML = '<i class="fa-solid fa-shield-halved" style="color:#059669;"></i> Audit &amp; Fix';
    btn.onclick = () => window.showAdminSection('audit');
    tabs.appendChild(btn);

    const sec = document.createElement('div');
    sec.id = 'admin-sec-audit';
    sec.className = 'admin-sec';
    sec.style.cssText = 'display:none;padding:16px;';
    sec.innerHTML = `
      <div class="vb-admin-card">
        <h3 style="margin-bottom:8px;color:#1c1710;">
          <i class="fa-solid fa-shield-halved" style="color:#059669;"></i> Milestone &amp; Wallet History Audit
        </h3>
        <p style="font-size:12px;color:#64748b;line-height:1.5;margin-bottom:12px;">
          Scans every user's transaction history to detect <b>ONLY duplicate One-Time Milestone claims</b>, syncs real <b>Posts &amp; Reels</b> counts, permanently locks claimed milestones, and handles <b>Double Withdrawal / Double Refund</b> discrepancies.
        </p>
        <button type="button" class="publish-btn" onclick="window.vbAdminScanAllUsersAudit()">
          <i class="fa-solid fa-magnifying-glass"></i> Scan All Users (Preview First)
        </button>
      </div>
      <div id="vb-admin-audit-results"></div>`;
    panel.appendChild(sec);

    if (typeof window.showAdminSection === 'function') {
      const origShow = window.showAdminSection;
      window.showAdminSection = (s) => {
        if (s === 'audit') {
          document.querySelectorAll('.admin-sec').forEach(x => x.style.display = 'none');
          document.querySelectorAll('#admin-panel-page .action-btn').forEach(x => x.classList.remove('primary'));
          sec.style.display = 'block';
          btn.classList.add('primary');
        } else {
          sec.style.display = 'none';
          btn.classList.remove('primary');
          origShow(s);
        }
      };
    }
  }

  // Boot safely
  bindSafeWithdrawForm();
  injectAdminAuditTab();
  new MutationObserver(() => {
    bindSafeWithdrawForm();
    injectAdminAuditTab();
  }).observe(document.body, { childList: true, subtree: true });

  onAuthStateChanged(auth, (user) => {
    if (user) {
      window.vbLoadCreatorMilestones(true);
    } else {
      safeCmState = null;
      safeClaimedSet = new Set();
      window.vbStopMilestoneTicker();
    }
  });
})();
