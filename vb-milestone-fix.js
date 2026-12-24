// =========================================================================
// VIBELY SAFE MILESTONE LOCK, HISTORY AUDIT, DOUBLE WITHDRAWAL FIX
// & DUPLICATE REELS THUMBNAIL DETECTOR + PROGRESSIVE ANTI-BAN (NO ADMIN UNBAN)
// Target Project: insta-story-da3ac (Withdraw Version Only)
// File: vb-milestone-fix.js (Load right after app.js in index.html)
// =========================================================================
import { getApps, getApp, initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { getAuth, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import {
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocs,
  updateDoc,
  deleteDoc,
  addDoc,
  onSnapshot,
  query,
  where,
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

  // Stop any old ticker from app.js so it can never overwrite creatorMilestones
  if (typeof window.vbStopMilestoneTicker === 'function') {
    try { window.vbStopMilestoneTicker(); } catch (e) {}
  }

  const EXPIRE_MS = 24 * 60 * 60 * 1000;
  const WITHDRAW_REQUIRED_STREAK = 15;
  const WITHDRAW_FEE_PERCENT = 10;
  const ADMIN_EMAILS = ['sudeep@gmail.com', 'admin@gmail.com'];

  // Duplicate Reels Auto-Ban Config (ONLY for Reels — NEVER Posts; NO Admin Unban)
  const DUP_REEL_BAN_MIN_COUNT = 2; // 2+ duplicate reels found & deleted => triggers next ban strike
  const DUP_HASH_MAX_DIST = 6;      // 64-bit dHash Hamming distance threshold (<=6 = ~90.6%+ same thumbnail)
  const DUP_BAN_TIERS = [
    { strike: 1, label: '24 Hours',  ms: 24 * 60 * 60 * 1000,      permanent: false },
    { strike: 2, label: '3 Days',    ms: 3 * 24 * 60 * 60 * 1000,  permanent: false },
    { strike: 3, label: '7 Days',    ms: 7 * 24 * 60 * 60 * 1000,  permanent: false },
    { strike: 4, label: 'Permanent', ms: 0,                        permanent: true  }
  ];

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
  const REEL_MILESTONES = MILESTONES.filter(m => m.category === 'reel');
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
  const isAdmin = () => ADMIN_EMAILS.includes((auth.currentUser?.email || '').toLowerCase());
  const tsMs = (ts) => ts?.toMillis ? ts.toMillis() : (typeof ts === 'number' ? ts : (ts?.seconds ? ts.seconds * 1000 : 0));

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
    const d = Math.floor(r / 86400);
    const h = Math.floor((r % 86400) / 3600);
    const m = Math.floor((r % 3600) / 60);
    const s = r % 60;
    if (d > 0) return `${d}d ${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
    return `${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
  };
  const normalizeWdStatus = (raw) => {
    const s = String(raw || 'Pending');
    if (s === 'Verified' || s === 'Paid') return 'Paid';
    if (s === 'Processing' || s === 'In Progress') return 'Processing';
    if (s === 'Rejected' || s === 'Cancelled (Duplicate)') return 'Rejected';
    return 'Pending';
  };
  const getNextBanTier = (currentStrikes) => {
    const next = Math.min(4, Math.max(1, toNum(currentStrikes, 0) + 1));
    return DUP_BAN_TIERS[next - 1];
  };

  /* =========================================================
     0. ANTI-BAN ENFORCER OVERLAY (REELS ONLY — NO ADMIN UNBAN)
     ========================================================= */
  let banWatchUnsub = null;
  let banCountdownTimer = null;

  function stopBanWatcher() {
    if (banWatchUnsub) { try { banWatchUnsub(); } catch (e) {} banWatchUnsub = null; }
    if (banCountdownTimer) { clearInterval(banCountdownTimer); banCountdownTimer = null; }
    const ov = document.getElementById('vb-reel-dup-ban-screen');
    if (ov) ov.remove();
  }

  function renderReelBanOverlay(banData) {
    if (isAdmin()) return; // Admin is never locked out by the overlay
    const now = Date.now();
    const isPermanent = !!banData?.permanent || toNum(banData?.strikeCount, 0) >= 4;
    const until = toNum(banData?.bannedUntil, 0);
    const isActive = isPermanent || until > now;

    if (!isActive) {
      if (banCountdownTimer) { clearInterval(banCountdownTimer); banCountdownTimer = null; }
      const existing = document.getElementById('vb-reel-dup-ban-screen');
      if (existing) existing.remove();
      return;
    }

    if (typeof window.vbStopAllMedia === 'function') window.vbStopAllMedia(null);

    let ov = document.getElementById('vb-reel-dup-ban-screen');
    if (!ov) {
      ov = document.createElement('div');
      ov.id = 'vb-reel-dup-ban-screen';
      ov.setAttribute('role', 'alertdialog');
      ov.setAttribute('aria-modal', 'true');
      ov.style.cssText = [
        'position:fixed;inset:0;width:100vw;height:100dvh;z-index:2147483635;',
        'background:radial-gradient(circle at 50% 25%,#2d0a0a 0%,#140606 60%,#070303 100%);',
        'display:flex;align-items:center;justify-content:center;padding:24px;text-align:center;',
        'color:#fff;overscroll-behavior:none;touch-action:none;'
      ].join('');
      document.body.appendChild(ov);
    }

    const strike = Math.min(4, Math.max(1, toNum(banData?.strikeCount, 1)));
    const remStr = isPermanent ? 'PERMANENT BAN' : fmtRem(until - now);
    const unlockDateStr = (!isPermanent && until > 0) ? new Date(until).toLocaleString('en-US') : '';

    ov.innerHTML = `
      <div style="width:100%;max-width:360px;background:linear-gradient(180deg,rgba(44,12,12,.97),rgba(18,6,6,.99));border:1.5px solid rgba(248,113,113,.55);border-radius:26px;padding:30px 22px;box-shadow:0 24px 60px rgba(0,0,0,.75);">
        <div style="width:74px;height:74px;margin:0 auto 16px;border-radius:50%;background:rgba(239,68,68,.18);border:2px solid #ef4444;display:flex;align-items:center;justify-content:center;font-size:32px;color:#f87171;">
          <i class="fa-solid ${isPermanent ? 'fa-ban' : 'fa-clock'}"></i>
        </div>
        <div style="display:inline-block;padding:4px 12px;border-radius:999px;background:rgba(239,68,68,.22);border:1px solid rgba(248,113,113,.45);color:#fca5a5;font-size:11px;font-weight:800;letter-spacing:.6px;margin-bottom:10px;">
          ANTI-BAN • STRIKE ${strike} / 4
        </div>
        <h2 style="font-size:20px;font-weight:800;color:#fecaca;margin-bottom:8px;">
          ${isPermanent ? 'Account Permanently Banned' : 'Account Temporarily Banned'}
        </h2>
        <p style="font-size:12.5px;color:#e5d3d3;line-height:1.6;margin-bottom:16px;">
          অতিরিক্ত ডুপ্লিকেট রিলস আপলোড করার কারণে আপনার অ্যাকাউন্টটি স্বয়ংক্রিয়ভাবে অ্যান্টি-ব্যান সিস্টেমে লক করা হয়েছে।
          ${isPermanent ? 'চতুর্থবার নিয়ম ভঙ্গের ফলে এই ব্যান স্থায়ী।' : 'নির্দিষ্ট সময় শেষ হলে অ্যাকাউন্ট নিজে থেকেই আনলক হবে।'}
        </p>
        <div style="background:rgba(0,0,0,.42);border:1px solid rgba(248,113,113,.38);border-radius:16px;padding:14px;margin-bottom:14px;">
          <div style="font-size:10.5px;color:#fca5a5;font-weight:700;text-transform:uppercase;letter-spacing:.6px;">
            ${isPermanent ? 'Status' : 'Time Remaining'}
          </div>
          <div id="vb-ban-live-timer" style="font-size:22px;font-weight:900;color:#fff;margin-top:4px;letter-spacing:.5px;">
            ${esc(remStr)}
          </div>
          ${unlockDateStr ? `<div style="font-size:10.5px;color:#cbd5e1;margin-top:4px;">Unlocks: ${esc(unlockDateStr)}</div>` : ''}
        </div>
        <div style="font-size:11px;color:#fca5a5;opacity:.88;margin-bottom:18px;">
          <i class="fa-solid fa-lock"></i> Automated System Lock — Manual/Admin unban is disabled.
        </div>
        <button type="button" id="vb-ban-logout-btn" style="width:100%;padding:12px;border:1px solid rgba(255,255,255,.28);border-radius:14px;background:rgba(255,255,255,.1);color:#fff;font-size:13.5px;font-weight:700;cursor:pointer;">
          <i class="fa-solid fa-right-from-bracket"></i> Log Out
        </button>
      </div>`;

    const logoutBtn = document.getElementById('vb-ban-logout-btn');
    if (logoutBtn) logoutBtn.onclick = () => signOut(auth).catch(() => {});

    if (banCountdownTimer) clearInterval(banCountdownTimer);
    if (!isPermanent) {
      banCountdownTimer = setInterval(() => {
        const rem = until - Date.now();
        if (rem <= 0) {
          clearInterval(banCountdownTimer);
          banCountdownTimer = null;
          const el = document.getElementById('vb-reel-dup-ban-screen');
          if (el) el.remove();
          window.showToast && window.showToast('✅ Temporary ban duration completed. Account unlocked.');
          return;
        }
        const tEl = document.getElementById('vb-ban-live-timer');
        if (tEl) tEl.textContent = fmtRem(rem);
      }, 1000);
    }
  }

  function startBanWatcher(user) {
    stopBanWatcher();
    if (!user || isAdmin()) return;
    banWatchUnsub = onSnapshot(doc(db, 'users', user.uid), (snap) => {
      if (!snap.exists()) return;
      const uData = snap.data() || {};
      renderReelBanOverlay(uData.reelDupBan || null);
    }, () => {});
  }

  /* =========================================================
     1. STRICT HISTORY CLASSIFIERS (ONLY ONE-TIME MILESTONES)
     ========================================================= */
  const NON_MILESTONE_KEYWORDS = [
    'activity reward', 'daily login', 'daily creator', 'daily post',
    'daily extra', 'saved reward', 'weekly mission', 'monthly bonus',
    'withdrawal refund', 'adjustment', 'duplicate', 'reversal', 'revoked', 'penalty', 'watch '
  ];

  function identifyOneTimeMilestoneTx(tx) {
    if (!tx || tx.type !== 'earn' || tx.isDuplicateAdjustment) return null;
    const amt = toNum(tx.amount, 0);
    if (amt <= 0) return null;

    if (tx.milestoneId && MILESTONE_BY_ID.has(tx.milestoneId)) {
      const def = MILESTONE_BY_ID.get(tx.milestoneId);
      return amt === def.coins ? def : null;
    }

    const low = String(tx.title || '').trim().toLowerCase();
    if (!low) return null;
    if (NON_MILESTONE_KEYWORDS.some(k => low.includes(k))) return null;

    const looksLikeMilestone =
      low.startsWith('milestone reward:') ||
      low.includes('milestone reward') ||
      low.includes('creator milestone') ||
      low.includes('মাইলস্টোন');
    if (!looksLikeMilestone) return null;

    for (const def of MILESTONES) {
      if (low.includes(def.labelEn.toLowerCase()) && amt === def.coins) return def;
    }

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
     2. READ-ONLY AUDIT ANALYZER (PREVIEW BEFORE APPLY)
     ========================================================= */
  function analyzeUserAudit(uid, uData, txDocs, realPosts, realReels, wdDocs) {
    const safeU = uData || {};
    const reversedDupTxIds = new Set(Array.isArray(safeU.reversedDuplicateTxIds) ? safeU.reversedDuplicateTxIds : []);
    const reversedWdFixIds = new Set(Array.isArray(safeU.reversedWithdrawFixIds) ? safeU.reversedWithdrawFixIds : []);
    const revokedReelMsSet = new Set(Array.isArray(safeU.revokedReelMilestoneIds) ? safeU.revokedReelMilestoneIds : []);

    const claimedSet = new Set(
      (Array.isArray(safeU.claimedMilestoneIds) ? safeU.claimedMilestoneIds : []).filter(id => MILESTONE_BY_ID.has(id))
    );
    const rawMsMap = (safeU.creatorMilestones && typeof safeU.creatorMilestones.milestones === 'object')
      ? safeU.creatorMilestones.milestones
      : {};
    Object.entries(rawMsMap).forEach(([id, val]) => {
      if (MILESTONE_BY_ID.has(id) && val && (val.status === 'claimed' || val.status === 'revoked')) {
        claimedSet.add(id);
      }
    });

    const msGroups = new Map();
    txDocs.forEach(tx => {
      const def = identifyOneTimeMilestoneTx(tx);
      if (!def) return;
      claimedSet.add(def.id);
      if (!msGroups.has(def.id)) msGroups.set(def.id, []);
      msGroups.get(def.id).push({ ...tx, _def: def });
    });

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

    const wdList = [...(wdDocs || [])].sort((a, b) => toNum(a.timestamp, 0) - toNum(b.timestamp, 0));
    const wdByTxId = new Map();
    wdList.forEach(w => { if (w.transactionId) wdByTxId.set(w.transactionId, w); });

    const refundTxs = txDocs.filter(isWithdrawalRefundTx).sort((a, b) => toNum(a.timestamp, 0) - toNum(b.timestamp, 0));
    const rejectedWdCount = wdList.filter(w => normalizeWdStatus(w.status) === 'Rejected' && !w.duplicateCancelled).length;
    const duplicateRefundTxs = [];
    const keptRefunds = [];

    refundTxs.forEach(tx => {
      const amt = toNum(tx.amount, 0);
      const ts = toNum(tx.timestamp, 0);
      const isCloseDup = keptRefunds.some(k => toNum(k.amount, 0) === amt && Math.abs(ts - toNum(k.timestamp, 0)) <= 15 * 60 * 1000);
      if (isCloseDup) {
        if (!reversedWdFixIds.has('ref_' + tx.id)) duplicateRefundTxs.push(tx);
      } else {
        keptRefunds.push(tx);
      }
    });
    if (wdList.length > 0 && keptRefunds.length > rejectedWdCount) {
      keptRefunds.slice(rejectedWdCount).forEach(tx => {
        if (!reversedWdFixIds.has('ref_' + tx.id) && !duplicateRefundTxs.some(d => d.id === tx.id)) {
          duplicateRefundTxs.push(tx);
        }
      });
    }
    const duplicateRefundCoins = duplicateRefundTxs.reduce((s, x) => s + toNum(x.amount, 0), 0);

    const spendTxs = txDocs.filter(isWithdrawalSpendTx).sort((a, b) => toNum(a.timestamp, 0) - toNum(b.timestamp, 0));
    const doubleSpendToRefund = [];
    const doublePaidWithdraws = [];
    const keptSpends = [];

    spendTxs.forEach(tx => {
      const amt = toNum(tx.amount, 0);
      const ts = toNum(tx.timestamp, 0);
      const st = normalizeWdStatus(tx.status);
      if (st === 'Rejected') return;

      const matchPrev = keptSpends.find(k => toNum(k.amount, 0) === amt && Math.abs(ts - toNum(k.timestamp, 0)) <= 5 * 60 * 1000);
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

    const storedProfilePosts = toNum(safeU.postCount, 0);
    const storedProfileReels = toNum(safeU.reelCount, 0);
    const storedCmPosts = toNum(safeU.creatorMilestones?.totalPosts, 0);
    const storedCmReels = toNum(safeU.creatorMilestones?.totalReels, 0);
    const needsCountSync =
      storedProfilePosts !== realPosts ||
      storedProfileReels !== realReels ||
      storedCmPosts !== realPosts ||
      storedCmReels !== realReels;

    const existingClaimedArr = Array.isArray(safeU.claimedMilestoneIds) ? safeU.claimedMilestoneIds : [];
    const needsClaimLockSync =
      Array.from(claimedSet).some(id => !existingClaimedArr.includes(id)) ||
      Array.from(claimedSet).some(id => {
        const st = rawMsMap[id]?.status;
        return st !== 'claimed' && st !== 'revoked';
      });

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
      revokedReelIds: Array.from(revokedReelMsSet),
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
     3. ATOMIC AUDIT EXECUTOR (IDEMPOTENT VIA runTransaction)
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
      const revokedReelSet = new Set(Array.isArray(uData.revokedReelMilestoneIds) ? uData.revokedReelMilestoneIds : []);
      const claimedSet = new Set(Array.isArray(uData.claimedMilestoneIds) ? uData.claimedMilestoneIds : []);
      audit.claimedIds.forEach(id => claimedSet.add(id));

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

      const existingCm = (uData.creatorMilestones && typeof uData.creatorMilestones === 'object') ? uData.creatorMilestones : {};
      const existingMs = (existingCm.milestones && typeof existingCm.milestones === 'object') ? existingCm.milestones : {};
      const dateSet = new Set();
      (Array.isArray(existingCm.storyDates) ? existingCm.storyDates : []).forEach(d => {
        if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)) dateSet.add(d);
      });
      (Array.isArray(uData.weeklyMission?.storyDays) ? uData.weeklyMission.storyDays : []).forEach(d => {
        if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)) dateSet.add(d);
      });
      const storyDates = Array.from(dateSet).sort();
      const activeStreak = calcStreak(storyDates, nowMs);
      const maxStreak = Math.max(toNum(existingCm.maxStoryStreak, 0), activeStreak);

      const mergedMs = {};
      MILESTONES.forEach(def => {
        const cur = (existingMs[def.id] && typeof existingMs[def.id] === 'object') ? existingMs[def.id] : {};
        if (revokedReelSet.has(def.id) || cur.status === 'revoked') {
          claimedSet.add(def.id);
          revokedReelSet.add(def.id);
          mergedMs[def.id] = {
            status: 'revoked',
            completedAt: cur.completedAt ? toNum(cur.completedAt) : null,
            expiresAt: null,
            claimedAt: cur.claimedAt ? toNum(cur.claimedAt) : null,
            revokedAt: cur.revokedAt ? toNum(cur.revokedAt) : nowMs,
            expiredAt: null
          };
        } else if (claimedSet.has(def.id) || cur.status === 'claimed') {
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
            } else if (def.category === 'reel' && prog < def.target) {
              mergedMs[def.id] = { status: 'locked', completedAt: null, expiresAt: null, claimedAt: null, expiredAt: null };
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
        revokedReelMilestoneIds: Array.from(revokedReelSet),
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
        claimedIds: Array.from(claimedSet),
        revokedReelIds: Array.from(revokedReelSet)
      };
    });

    if (!txOutcome.changed) return txOutcome;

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
        updateDoc(doc(db, `users/${uid}/transactions`, spd.txId), { status: 'Rejected' }).catch(() => {});
      }
    }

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
     4. SAFE ONE-TIME MILESTONES ENGINE (OVERRIDES app.js)
     ========================================================= */
  let safeCmState = null;
  let safeClaimedSet = new Set();
  let safeRevokedReelSet = new Set();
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
      if (safeClaimedSet.has(def.id) || safeRevokedReelSet.has(def.id)) return false;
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
      const claimedCount = defs.filter(d =>
        !safeRevokedReelSet.has(d.id) &&
        (safeClaimedSet.has(d.id) || safeCmState.milestones[d.id]?.status === 'claimed')
      ).length;
      htmlOut += `<div class="vb-cm-section-label"><span>${meta.label}</span><span>${claimedCount}/${defs.length} Claimed</span></div>`;

      defs.forEach(def => {
        const rawM = safeCmState.milestones[def.id] || { status: 'locked' };
        const isRevoked = safeRevokedReelSet.has(def.id) || rawM.status === 'revoked';
        const isClaimed = !isRevoked && (safeClaimedSet.has(def.id) || rawM.status === 'claimed');
        const status = isRevoked ? 'revoked' : (isClaimed ? 'claimed' : rawM.status);
        const curRaw = getProgress(safeCmState, def, activeStreak);
        const curDisp = Math.min(curRaw, def.target);
        const pct = Math.min(100, Math.round((curDisp / def.target) * 100));
        const remMs = toNum(rawM.expiresAt, 0) - nowMs;

        let cardCls = 'vb-cm-item', footLeft = '', actionBtn = '';
        if (status === 'revoked') {
          cardCls += ' is-expired';
          footLeft = `<span class="vb-cm-countdown" style="color:#dc2626;"><i class="fa-solid fa-triangle-exclamation"></i> Revoked (Duplicate Reels Deducted)</span>`;
          actionBtn = `<button type="button" class="vb-cm-claim-btn expired" style="background:#fee2e2;color:#b91c1c;" disabled><i class="fa-solid fa-ban"></i> Revoked</button>`;
        } else if (status === 'claimed') {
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
            <div class="vb-cm-bar"><div class="vb-cm-fill" style="width:${status !== 'locked' && status !== 'revoked' ? 100 : pct}%"></div></div>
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
        if (safeClaimedSet.has(def.id) || safeRevokedReelSet.has(def.id)) return;
        const m = safeCmState.milestones[def.id];
        if (m && m.status === 'claimable' && m.expiresAt && nowMs >= m.expiresAt) {
          m.status = 'expired';
          m.expiredAt = nowMs;
          newlyExpired.push(def.id);
        }
      });
      if (newlyExpired.length > 0 && auth.currentUser) {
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
            safeRevokedReelSet = new Set(fixRes.revokedReelIds || []);
            if (fixRes.msDeduct > 0 && window.showToast) {
              window.showToast(`ℹ️ Duplicate milestone coins adjusted (-${fixRes.msDeduct.toLocaleString()} 🪙).`);
            }
            if (fixRes.spdRefund > 0 && window.showToast) {
              window.showToast(`✅ Duplicate withdrawal refunded (+${fixRes.spdRefund.toLocaleString()} 🪙).`);
            }
          }
        } else {
          safeClaimedSet = new Set(audit.claimedIds);
          safeRevokedReelSet = new Set(audit.revokedReelIds || []);
          const cm = uData.creatorMilestones || {};
          const ms = {};
          MILESTONES.forEach(def => {
            const m = (cm.milestones && cm.milestones[def.id]) ? { ...cm.milestones[def.id] } : { status: 'locked' };
            if (safeRevokedReelSet.has(def.id)) m.status = 'revoked';
            else if (safeClaimedSet.has(def.id)) m.status = 'claimed';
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

        const localMe = (window.allUsers || []).find(u => (u.uid || u.id) === user.uid);
        if (localMe) {
          localMe.postCount = realPosts;
          localMe.reelCount = realReels;
          localMe.creatorMilestones = safeCmState;
          localMe.claimedMilestoneIds = Array.from(safeClaimedSet);
          localMe.revokedReelMilestoneIds = Array.from(safeRevokedReelSet);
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
        const revokedSet = new Set(Array.isArray(uData.revokedReelMilestoneIds) ? uData.revokedReelMilestoneIds : []);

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
          if (revokedSet.has(def.id) || cur.status === 'revoked') {
            cur.status = 'revoked';
            mergedMs[def.id] = cur;
            return;
          }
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
          revokedSet,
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
        safeRevokedReelSet = res.revokedSet;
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

  async function executeMilestoneClaimAtomic(milestoneId) {
    const user = auth.currentUser;
    const def = MILESTONE_BY_ID.get(milestoneId);
    if (!user || !def || claimingIds.has(milestoneId)) return;

    claimingIds.add(milestoneId);
    renderSafeMilestonesUI();

    try {
      const histSnap = await getDocs(collection(db, `users/${user.uid}/transactions`));
      const alreadyInHistory = histSnap.docs.some(d => {
        const matched = identifyOneTimeMilestoneTx({ id: d.id, ...d.data() });
        return matched && matched.id === milestoneId;
      });

      const userRef = doc(db, 'users', user.uid);
      const nowMs = Date.now();

      const txRes = await runTransaction(db, async (transaction) => {
        const snap = await transaction.get(userRef);
        if (!snap.exists()) throw new Error('USER_NOT_FOUND');
        const uData = snap.data() || {};
        const cm = (uData.creatorMilestones && typeof uData.creatorMilestones === 'object') ? uData.creatorMilestones : {};
        const existingMs = (cm.milestones && typeof cm.milestones === 'object') ? cm.milestones : {};
        const claimedArr = Array.isArray(uData.claimedMilestoneIds) ? [...uData.claimedMilestoneIds] : [];
        const revokedArr = Array.isArray(uData.revokedReelMilestoneIds) ? uData.revokedReelMilestoneIds : [];
        const m = existingMs[milestoneId] ? { ...existingMs[milestoneId] } : { status: 'locked' };

        if (revokedArr.includes(milestoneId) || m.status === 'revoked') {
          throw new Error('REVOKED');
        }
        if (alreadyInHistory || claimedArr.includes(milestoneId) || m.status === 'claimed') {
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
        if (safeCmState?.milestones?.[milestoneId]) safeCmState.milestones[milestoneId].status = 'expired';
        window.showToast && window.showToast('⌛ 24-hour claim window expired for this reward.');
      } else {
        safeClaimedSet = new Set(txRes.nextClaimed);
        if (safeCmState) safeCmState.milestones[milestoneId] = txRes.lockedMilestone;
        if (typeof window.vbSyncWalletBalance === 'function') window.vbSyncWalletBalance(txRes.newBalance);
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
      if (msg === 'REVOKED') {
        safeRevokedReelSet.add(milestoneId);
        if (safeCmState?.milestones?.[milestoneId]) safeCmState.milestones[milestoneId].status = 'revoked';
        window.showToast && window.showToast('🚫 This milestone was revoked due to duplicate reels.');
      } else if (msg === 'ALREADY_CLAIMED') {
        safeClaimedSet.add(milestoneId);
        if (safeCmState?.milestones?.[milestoneId]) safeCmState.milestones[milestoneId].status = 'claimed';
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
    if (!navigator.onLine) return window.showToast && window.showToast('Please connect to the internet to claim rewards.');
    if (safeRevokedReelSet.has(milestoneId) || safeCmState?.milestones?.[milestoneId]?.status === 'revoked') {
      return window.showToast && window.showToast('🚫 Revoked due to duplicate reels.');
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
      setTimeout(() => { if (adClaimPendingMs === milestoneId) adClaimPendingMs = null; }, 35000);
    } else {
      executeMilestoneClaimAtomic(milestoneId);
    }
  };

  /* =========================================================
     5. ATOMIC WITHDRAWAL SUBMIT & ADMIN RESOLVE (NO DOUBLE DEDUCT/REFUND)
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
          transaction.update(userRef, { walletBalance: nextBal, activeWithdrawLockAt: nowMs });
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
            transaction.update(userRef, { walletBalance: toNum(uSnap.data()?.walletBalance, 0) + refundCoins });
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
     6. DUPLICATE REELS THUMBNAIL ENGINE (REELS ONLY)
     ========================================================= */
  const REEL_HASH_CACHE_KEY = 'vb_reel_thumb_fp_v1';
  let reelFpCache = {};
  try { reelFpCache = JSON.parse(localStorage.getItem(REEL_HASH_CACHE_KEY) || '{}') || {}; } catch (e) { reelFpCache = {}; }
  function saveReelFpCache() {
    try {
      const entries = Object.entries(reelFpCache).slice(-600);
      localStorage.setItem(REEL_HASH_CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
    } catch (e) {}
  }

  function computeDHashFromSource(sourceEl, wSrc, hSrc) {
    const c = document.createElement('canvas');
    c.width = 9;
    c.height = 8;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(sourceEl, 0, 0, wSrc, hSrc, 0, 0, 9, 8);
    const data = ctx.getImageData(0, 0, 9, 8).data;
    const grays = [];
    for (let i = 0; i < data.length; i += 4) {
      grays.push(data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114);
    }
    // Check variance so pure solid-black frames do not falsely match unrelated videos
    const mean = grays.reduce((s, v) => s + v, 0) / grays.length;
    const variance = grays.reduce((s, v) => s + (v - mean) * (v - mean), 0) / grays.length;
    let bits = '';
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        bits += grays[y * 9 + x] > grays[y * 9 + x + 1] ? '1' : '0';
      }
    }
    return { hash: bits, variance };
  }

  function captureThumbDataUrl(sourceEl, wSrc, hSrc) {
    try {
      const c = document.createElement('canvas');
      c.width = 96;
      c.height = 128;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, 96, 128);
      const scale = Math.max(96 / (wSrc || 96), 128 / (hSrc || 128));
      const dw = wSrc * scale;
      const dh = hSrc * scale;
      ctx.drawImage(sourceEl, (96 - dw) / 2, (128 - dh) / 2, dw, dh);
      return c.toDataURL('image/jpeg', 0.65);
    } catch (e) {
      return '';
    }
  }

  function hammingDistance(h1, h2) {
    if (!h1 || !h2 || h1.length !== h2.length) return 999;
    let d = 0;
    for (let i = 0; i < h1.length; i++) {
      if (h1[i] !== h2[i]) d++;
    }
    return d;
  }

  function getCloudinaryThumbUrl(url, sec = 1) {
    if (!url || !url.includes('res.cloudinary.com') || !url.includes('/video/upload/')) return '';
    return url
      .replace('/video/upload/', `/video/upload/so_${sec},w_160,h_200,c_fill,f_jpg,q_auto/`)
      .replace(/\.(mp4|webm|mov|m4v|3gp|mkv)(\?.*)?$/i, '.jpg');
  }

  function hashImageUrl(imgUrl) {
    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      let done = false;
      const finish = (val) => { if (!done) { done = true; resolve(val); } };
      const timer = setTimeout(() => finish(null), 6500);
      img.onload = () => {
        clearTimeout(timer);
        try {
          const { hash, variance } = computeDHashFromSource(img, img.naturalWidth || 64, img.naturalHeight || 64);
          finish({ hash, variance, thumbUrl: imgUrl, w: img.naturalWidth, h: img.naturalHeight });
        } catch (e) {
          finish(null);
        }
      };
      img.onerror = () => { clearTimeout(timer); finish(null); };
      img.src = imgUrl;
    });
  }

  function hashVideoElement(videoUrl) {
    return new Promise((resolve) => {
      const v = document.createElement('video');
      v.crossOrigin = 'anonymous';
      v.muted = true;
      v.playsInline = true;
      v.preload = 'auto';
      let done = false;
      const cleanup = (val) => {
        if (done) return;
        done = true;
        try { v.pause(); v.removeAttribute('src'); v.load(); } catch (e) {}
        resolve(val);
      };
      const timer = setTimeout(() => cleanup(null), 8500);

      v.onerror = () => { clearTimeout(timer); cleanup(null); };
      v.onloadedmetadata = () => {
        const dur = isFinite(v.duration) ? v.duration : 0;
        const seekTo = dur > 1.2 ? Math.min(1.0, dur * 0.22) : Math.max(0.05, dur * 0.25);
        const grab = () => {
          clearTimeout(timer);
          const meta = { duration: Number(dur.toFixed(1)), w: v.videoWidth || 0, h: v.videoHeight || 0 };
          try {
            const { hash, variance } = computeDHashFromSource(v, v.videoWidth || 160, v.videoHeight || 200);
            const thumbUrl = captureThumbDataUrl(v, v.videoWidth || 160, v.videoHeight || 200);
            cleanup({ ...meta, hash, variance, thumbUrl, method: 'video-frame' });
          } catch (e) {
            // CORS blocked pixel read — still keep duration & resolution for fallback
            cleanup({ ...meta, hash: '', variance: 0, thumbUrl: '', method: 'meta-only' });
          }
        };
        v.onseeked = grab;
        try {
          v.currentTime = seekTo;
        } catch (e) {
          v.onloadeddata = grab;
        }
      };
      v.src = videoUrl;
      try { v.load(); } catch (e) {}
    });
  }

  async function extractReelFingerprint(reel) {
    const url = String(reel.mediaUrl || '').trim();
    const normUrl = url.split('?')[0].split('#')[0];
    if (!url) return { hash: '', variance: 0, duration: 0, w: 0, h: 0, thumbUrl: '', normUrl: '' };

    const cached = reelFpCache[reel.id];
    if (cached && cached.normUrl === normUrl && (cached.hash || cached.duration > 0)) {
      return cached;
    }

    let fp = null;
    if (url.includes('res.cloudinary.com') && url.includes('/video/upload/')) {
      fp = await hashImageUrl(getCloudinaryThumbUrl(url, 1));
      if (!fp || fp.variance < 12) {
        const fp0 = await hashImageUrl(getCloudinaryThumbUrl(url, 0));
        if (fp0 && (!fp || fp0.variance > fp.variance)) fp = fp0;
      }
      if (fp) fp = { ...fp, duration: 0, method: 'cloudinary-thumb', normUrl };
    }
    if (!fp) {
      const vfp = await hashVideoElement(url);
      if (vfp) fp = { ...vfp, normUrl };
    }
    if (!fp) {
      fp = { hash: '', variance: 0, duration: 0, w: 0, h: 0, thumbUrl: '', method: 'url-only', normUrl };
    }

    // Store compact cache (skip huge dataURL in localStorage to keep storage small)
    reelFpCache[reel.id] = {
      normUrl,
      hash: fp.hash || '',
      variance: Math.round(fp.variance || 0),
      duration: fp.duration || 0,
      w: fp.w || 0,
      h: fp.h || 0,
      thumbUrl: (fp.thumbUrl && fp.thumbUrl.startsWith('http')) ? fp.thumbUrl : '',
      method: fp.method || ''
    };
    return fp;
  }

  function areReelsDuplicate(orig, cand) {
    const u1 = (orig.fp.normUrl || '').trim();
    const u2 = (cand.fp.normUrl || '').trim();
    if (u1 && u2 && u1 === u2) return { match: true, reason: 'Exact same video URL' };

    const h1 = orig.fp.hash;
    const h2 = cand.fp.hash;
    if (h1 && h2) {
      const bothLowVar = (orig.fp.variance < 14 && cand.fp.variance < 14);
      const dist = hammingDistance(h1, h2);
      const durOk = (!orig.fp.duration || !cand.fp.duration || Math.abs(orig.fp.duration - cand.fp.duration) <= 2.2);
      if (!bothLowVar && dist <= DUP_HASH_MAX_DIST && durOk) {
        const simPct = Math.round(((64 - dist) / 64) * 100);
        return { match: true, reason: `Same Thumbnail (${simPct}% match)` };
      }
      if (bothLowVar && dist <= 2 && orig.fp.duration > 0 && cand.fp.duration > 0 && Math.abs(orig.fp.duration - cand.fp.duration) <= 0.4) {
        return { match: true, reason: `Same Frame & Duration (${cand.fp.duration}s)` };
      }
    }

    // Fallback when CORS prevents reading pixels
    if (
      orig.fp.duration > 0 && cand.fp.duration > 0 &&
      Math.abs(orig.fp.duration - cand.fp.duration) <= 0.3 &&
      orig.fp.w > 0 && orig.fp.w === cand.fp.w &&
      orig.fp.h > 0 && orig.fp.h === cand.fp.h
    ) {
      const c1 = String(orig.caption || '').trim().toLowerCase();
      const c2 = String(cand.caption || '').trim().toLowerCase();
      if (c1 && c1 === c2) {
        return { match: true, reason: `Same Duration, Size & Caption (${cand.fp.duration}s)` };
      }
    }
    return { match: false, reason: '' };
  }

  let lastDupReelScan = [];
  let lastBannedUsersList = [];

  function computeReelMilestoneRevocations(uData, txDocs, remainingReels) {
    const revokedAlready = new Set(Array.isArray(uData.revokedReelMilestoneIds) ? uData.revokedReelMilestoneIds : []);
    const claimedSet = new Set(Array.isArray(uData.claimedMilestoneIds) ? uData.claimedMilestoneIds : []);
    const msMap = (uData.creatorMilestones && typeof uData.creatorMilestones.milestones === 'object')
      ? uData.creatorMilestones.milestones
      : {};

    Object.entries(msMap).forEach(([id, val]) => {
      if (val && val.status === 'claimed') claimedSet.add(id);
    });
    (txDocs || []).forEach(tx => {
      const def = identifyOneTimeMilestoneTx(tx);
      if (def && def.category === 'reel') claimedSet.add(def.id);
    });

    const toRevoke = [];
    REEL_MILESTONES.forEach(def => {
      if (revokedAlready.has(def.id)) return;
      if (claimedSet.has(def.id) && remainingReels < def.target) {
        toRevoke.push(def);
      }
    });
    return toRevoke;
  }

  function renderDupReelsScanResults() {
    const out = document.getElementById('vb-admin-dupreels-results');
    if (!out) return;

    const affected = lastDupReelScan;
    const totalDups = affected.reduce((s, a) => s + a.duplicates.length, 0);
    const totalDeduct = affected.reduce((s, a) => s + a.deductCoins, 0);
    const totalBanTargets = affected.filter(a => a.willTriggerBan).length;

    let html = `
      <div class="vb-admin-card" style="background:#fffdf5;border-color:#d4af37;">
        <div style="font-weight:800;font-size:14px;color:#1c1710;margin-bottom:8px;">
          🎬 Duplicate Reels Summary (Reels Only)
        </div>
        <div style="font-size:12px;line-height:1.7;color:#475569;">
          <div>• Users with Duplicate Reels: <b style="color:#dc2626;">${affected.length} users (${totalDups} duplicate reels)</b></div>
          <div>• Reel Milestone Coins to Deduct: <b style="color:#b45309;">-${totalDeduct.toLocaleString()} Coins (₹${(totalDeduct / 100).toFixed(2)})</b></div>
          <div>• Auto Anti-Ban Triggers (${DUP_REEL_BAN_MIN_COUNT}+ dups): <b style="color:#991b1b;">${totalBanTargets} users</b></div>
        </div>
        ${affected.length > 0 ? `
          <button type="button" class="publish-btn" style="margin-top:12px;background:#dc2626 !important;color:#fff !important;" onclick="window.vbAdminCleanAllDupReels()">
            <i class="fa-solid fa-trash-can"></i> Delete All ${totalDups} Duplicate Reels, Deduct Coins &amp; Apply Anti-Ban
          </button>` : `<div style="margin-top:10px;color:#059669;font-weight:700;font-size:12.5px;">✅ No duplicate reels detected across any user!</div>`}
      </div>`;

    affected.forEach((a, idx) => {
      const banNotice = a.willTriggerBan
        ? `<div style="margin-top:8px;padding:7px 10px;border-radius:10px;background:#fef2f2;border:1px solid #fecaca;color:#991b1b;font-size:11.5px;font-weight:700;">
             <i class="fa-solid fa-gavel"></i> Auto Anti-Ban: Strike ${a.nextBanTier.strike}/4 → <b>${a.nextBanTier.label}</b> (Admin cannot unban)
           </div>`
        : `<div style="margin-top:8px;font-size:11px;color:#64748b;">
             <i class="fa-solid fa-circle-info"></i> Below ${DUP_REEL_BAN_MIN_COUNT}-duplicate ban threshold (only duplicates deleted &amp; coins adjusted).
           </div>`;

      const msRevokeHtml = a.revokedMilestones.length > 0
        ? a.revokedMilestones.map(m =>
            `<div style="font-size:11.5px;color:#b91c1c;">• <b>${esc(m.title)}</b> revoked (${a.remainingReels} &lt; ${m.target}) → Deduct <b>-${m.coins.toLocaleString()} 🪙 (₹${m.rupees})</b></div>`
          ).join('')
        : `<div style="font-size:11.5px;color:#059669;">• No claimed reel milestone falls below target (${a.remainingReels} reels remain).</div>`;

      const thumbPreviewHtml = a.duplicates.slice(0, 8).map(d => {
        const tSrc = d.fp.thumbUrl || getCloudinaryThumbUrl(d.mediaUrl, 1);
        return `
          <div style="width:74px;flex-shrink:0;border:1.5px solid #fca5a5;border-radius:10px;overflow:hidden;background:#0f0f1e;text-align:center;">
            ${tSrc
              ? `<img src="${esc(tSrc)}" style="width:74px;height:96px;object-fit:cover;display:block;">`
              : `<video src="${esc(d.mediaUrl)}#t=0.5" muted playsinline preload="metadata" style="width:74px;height:96px;object-fit:cover;display:block;"></video>`}
            <div style="font-size:9px;color:#fca5a5;padding:3px 2px;background:#1f0a0a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;" title="${esc(d.matchReason)}">DUP</div>
          </div>`;
      }).join('');

      html += `
        <div class="vb-admin-card">
          <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px;">
            <img src="${esc(a.avatar)}" style="width:40px;height:40px;border-radius:50%;object-fit:cover;">
            <div style="flex:1;min-width:0;">
              <div style="font-weight:800;font-size:13.5px;color:#0f172a;">${esc(a.name)}</div>
              <div style="font-size:11px;color:#64748b;">
                Wallet: <b>${a.currentBalance.toLocaleString()} 🪙</b> • Prev Strikes: <b>${a.currentStrikes}/4</b>
              </div>
            </div>
          </div>
          <div style="font-size:11.5px;color:#334155;background:#f8fafc;padding:7px 10px;border-radius:10px;margin-bottom:8px;">
            Total Reels: <b>${a.totalReels}</b> → Deleting <b style="color:#dc2626;">${a.duplicates.length}</b> Duplicates → Remaining: <b style="color:#059669;">${a.remainingReels}</b>
          </div>
          ${msRevokeHtml}
          ${banNotice}
          <div style="display:flex;gap:8px;overflow-x:auto;padding:10px 0 4px;">
            ${thumbPreviewHtml}
          </div>
          <button type="button" class="action-btn" style="width:100%;margin-top:8px;padding:10px;background:#dc2626 !important;color:#fff !important;border:none;" onclick="window.vbAdminCleanSingleDupUser(${idx})">
            <i class="fa-solid fa-trash-can"></i> Delete ${a.duplicates.length} Dup Reels${a.deductCoins > 0 ? ' &amp; Deduct -' + a.deductCoins.toLocaleString() + '🪙' : ''}${a.willTriggerBan ? ' + Strike ' + a.nextBanTier.strike : ''}
          </button>
        </div>`;
    });

    // Read-Only Active Auto-Bans Section (ZERO Unban button — Locked)
    if (lastBannedUsersList.length > 0) {
      const now = Date.now();
      html += `<div class="vb-admin-card" style="border-color:#fca5a5;background:#fff5f5;">
        <div style="font-weight:800;font-size:13.5px;color:#991b1b;margin-bottom:8px;">
          🔒 Active Duplicate-Reel Auto-Bans (${lastBannedUsersList.length}) — Admin Unban Disabled
        </div>
        ${lastBannedUsersList.map(b => {
          const perm = !!b.ban.permanent || toNum(b.ban.strikeCount, 0) >= 4;
          const rem = perm ? 'PERMANENT' : fmtRem(toNum(b.ban.bannedUntil, 0) - now);
          return `
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 0;border-top:1px solid #fecaca;font-size:12px;">
              <div>
                <b style="color:#1c1710;">${esc(b.name)}</b>
                <div style="font-size:10.5px;color:#991b1b;">Strike ${toNum(b.ban.strikeCount, 1)}/4 • ${esc(rem)}</div>
              </div>
              <span style="font-size:10px;font-weight:800;padding:4px 8px;border-radius:999px;background:#fee2e2;color:#b91c1c;">🔒 LOCKED</span>
            </div>`;
        }).join('')}
      </div>`;
    }

    out.innerHTML = html;
  }

  window.vbAdminScanDuplicateReels = async () => {
    if (!isAdmin()) return window.showToast && window.showToast('Admin access required.');
    const out = document.getElementById('vb-admin-dupreels-results');
    if (out) {
      out.innerHTML = '<div class="spinner" style="margin:22px auto;"></div><p id="vb-dup-scan-prog" style="text-align:center;font-size:12px;color:#64748b;">Loading all reels &amp; users...</p>';
    }

    try {
      const [uSnap, rSnap] = await Promise.all([
        getDocs(collection(db, 'users')),
        getDocs(collection(db, 'reels'))
      ]);

      const usersMap = new Map();
      const activeBans = [];
      const now = Date.now();
      uSnap.forEach(d => {
        const data = d.data() || {};
        if (data.isDeleted) return;
        usersMap.set(d.id, data);
        const b = data.reelDupBan;
        if (b && (b.permanent || toNum(b.bannedUntil, 0) > now)) {
          activeBans.push({ uid: d.id, name: data.name || 'User', ban: b });
        }
      });
      lastBannedUsersList = activeBans;

      // Group reels by uid (REELS ONLY — NEVER POSTS)
      const reelsByUser = new Map();
      rSnap.forEach(d => {
        const item = { id: d.id, ...d.data() };
        if (!item.uid) return;
        if (!reelsByUser.has(item.uid)) reelsByUser.set(item.uid, []);
        reelsByUser.get(item.uid).push(item);
      });

      // Only scan users who have at least 2 reels
      const candidateUsers = [];
      let totalVideosToHash = 0;
      reelsByUser.forEach((list, uid) => {
        if (list.length >= 2 && usersMap.has(uid)) {
          list.sort((a, b) => tsMs(a.timestamp) - tsMs(b.timestamp)); // oldest first = original
          candidateUsers.push({ uid, reels: list });
          totalVideosToHash += list.length;
        }
      });

      let hashedCount = 0;
      const results = [];

      for (const entry of candidateUsers) {
        const uid = entry.uid;
        const uData = usersMap.get(uid) || {};
        const originals = [];
        const duplicates = [];

        for (const reel of entry.reels) {
          hashedCount++;
          const progEl = document.getElementById('vb-dup-scan-prog');
          if (progEl) {
            progEl.textContent = `Analyzing reel thumbnails (${hashedCount} / ${totalVideosToHash})...`;
          }
          const fp = await extractReelFingerprint(reel);
          const enriched = { ...reel, fp };

          let matchedOrig = null;
          let matchReason = '';
          for (const orig of originals) {
            const cmp = areReelsDuplicate(orig, enriched);
            if (cmp.match) {
              matchedOrig = orig;
              matchReason = cmp.reason;
              break;
            }
          }
          if (matchedOrig) {
            duplicates.push({ ...enriched, originalId: matchedOrig.id, matchReason });
          } else {
            originals.push(enriched);
          }
        }

        if (duplicates.length > 0) {
          let txDocs = [];
          try {
            const txSnap = await getDocs(collection(db, `users/${uid}/transactions`));
            txDocs = txSnap.docs.map(d => ({ id: d.id, ...d.data() }));
          } catch (e) {}

          const totalReels = entry.reels.length;
          const remainingReels = Math.max(0, totalReels - duplicates.length);
          const revokedMilestones = computeReelMilestoneRevocations(uData, txDocs, remainingReels);
          const deductCoins = revokedMilestones.reduce((s, m) => s + m.coins, 0);
          const currentStrikes = toNum(uData.reelDupBan?.strikeCount, 0);
          const willTriggerBan = duplicates.length >= DUP_REEL_BAN_MIN_COUNT && !ADMIN_EMAILS.includes((uData.email || '').toLowerCase());
          const nextBanTier = getNextBanTier(currentStrikes);

          results.push({
            uid,
            name: uData.name || 'Unknown User',
            email: uData.email || '',
            avatar: uData.avatar || 'https://picsum.photos/100',
            currentBalance: toNum(uData.walletBalance, 0),
            totalReels,
            remainingReels,
            duplicates,
            revokedMilestones,
            deductCoins,
            currentStrikes,
            willTriggerBan,
            nextBanTier
          });
        }
      }

      saveReelFpCache();
      results.sort((a, b) => b.duplicates.length - a.duplicates.length || b.deductCoins - a.deductCoins);
      lastDupReelScan = results;
      renderDupReelsScanResults();
    } catch (e) {
      console.error('Duplicate reels scan failed:', e);
      if (out) out.innerHTML = `<p style="text-align:center;color:#dc2626;padding:16px;">Scan failed: ${esc(e?.message || 'Check connection & rules')}</p>`;
    }
  };

  async function executeDuplicateReelsPenalty(entry) {
    if (!entry || !entry.uid || !entry.duplicates.length) return { deleted: 0, deducted: 0 };
    const uid = entry.uid;
    const nowMs = Date.now();

    // 1. Delete ONLY the detected duplicate reels from `reels` collection
    const deletedIds = [];
    for (const dup of entry.duplicates) {
      try {
        await deleteDoc(doc(db, 'reels', dup.id));
        deletedIds.push(dup.id);
        delete reelFpCache[dup.id];
      } catch (e) {
        console.warn('Failed to delete duplicate reel', dup.id, e);
      }
    }
    if (!deletedIds.length) return { deleted: 0, deducted: 0 };
    saveReelFpCache();

    // Remove deleted reels from local memory if loaded
    if (Array.isArray(window.allReelsGlobal)) {
      const delSet = new Set(deletedIds);
      window.allReelsGlobal = window.allReelsGlobal.filter(r => !delSet.has(r.id));
    }

    // 2. Re-count real remaining reels in Firestore for exact accuracy
    const freshReelsSnap = await getDocs(query(collection(db, 'reels'), where('uid', '==', uid)));
    const actualRemainingReels = freshReelsSnap.size;

    let txDocs = [];
    try {
      const txSnap = await getDocs(collection(db, `users/${uid}/transactions`));
      txDocs = txSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    } catch (e) {}

    // 3. Atomic Wallet Deduction + Reel Milestone Revocation + Progressive Anti-Ban (NO Unban)
    const userRef = doc(db, 'users', uid);
    const outcome = await runTransaction(db, async (transaction) => {
      const snap = await transaction.get(userRef);
      if (!snap.exists()) return { deducted: 0, revokedDefs: [], appliedBan: null };
      const uData = snap.data() || {};

      const toRevoke = computeReelMilestoneRevocations(uData, txDocs, actualRemainingReels);
      const deductCoins = toRevoke.reduce((s, m) => s + m.coins, 0);

      const oldBalance = toNum(uData.walletBalance, 0);
      const rawNextBal = oldBalance - deductCoins;
      const newBalance = Math.max(0, rawNextBal);
      const shortfall = rawNextBal < 0 ? Math.abs(rawNextBal) : 0;

      const claimedSet = new Set(Array.isArray(uData.claimedMilestoneIds) ? uData.claimedMilestoneIds : []);
      const revokedSet = new Set(Array.isArray(uData.revokedReelMilestoneIds) ? uData.revokedReelMilestoneIds : []);
      const existingCm = (uData.creatorMilestones && typeof uData.creatorMilestones === 'object') ? { ...uData.creatorMilestones } : {};
      const existingMs = (existingCm.milestones && typeof existingCm.milestones === 'object') ? { ...existingCm.milestones } : {};

      toRevoke.forEach(def => {
        claimedSet.add(def.id);
        revokedSet.add(def.id);
        const cur = existingMs[def.id] || {};
        existingMs[def.id] = {
          status: 'revoked',
          completedAt: cur.completedAt || null,
          expiresAt: null,
          claimedAt: cur.claimedAt || null,
          revokedAt: nowMs,
          expiredAt: null
        };
      });

      // Reset any unclaimed 'claimable' reel milestones that are now below target
      REEL_MILESTONES.forEach(def => {
        if (revokedSet.has(def.id) || claimedSet.has(def.id)) return;
        const cur = existingMs[def.id];
        if (cur && cur.status === 'claimable' && actualRemainingReels < def.target) {
          existingMs[def.id] = { status: 'locked', completedAt: null, expiresAt: null, claimedAt: null, expiredAt: null };
        }
      });

      const patch = {
        reelCount: actualRemainingReels,
        claimedMilestoneIds: Array.from(claimedSet),
        revokedReelMilestoneIds: Array.from(revokedSet),
        'creatorMilestones.totalReels': actualRemainingReels,
        'creatorMilestones.milestones': existingMs,
        'creatorMilestones.updatedAt': nowMs
      };

      if (deductCoins > 0) {
        patch.walletBalance = newBalance;
        if (shortfall > 0) {
          patch.duplicateRecoveryShortfall = toNum(uData.duplicateRecoveryShortfall, 0) + shortfall;
        }
      }

      // Progressive Anti-Ban (ONLY for Reels, Strike 1=24h, 2=3d, 3=7d, 4=Permanent — Immutable by Admin)
      let appliedBan = null;
      const isTargetAdmin = ADMIN_EMAILS.includes((uData.email || '').toLowerCase());
      if (deletedIds.length >= DUP_REEL_BAN_MIN_COUNT && !isTargetAdmin) {
        const prevBan = (uData.reelDupBan && typeof uData.reelDupBan === 'object') ? uData.reelDupBan : {};
        const prevStrikes = toNum(prevBan.strikeCount, 0);
        const tier = getNextBanTier(prevStrikes);
        const prevHistory = Array.isArray(prevBan.history) ? prevBan.history : [];
        const bannedUntil = tier.permanent ? 0 : (nowMs + tier.ms);

        appliedBan = {
          strikeCount: tier.strike,
          permanent: tier.permanent,
          bannedAt: nowMs,
          bannedUntil,
          durationLabel: tier.label,
          reason: `Deleted ${deletedIds.length} duplicate reels`,
          lockedNoAdminUnban: true,
          history: [
            ...prevHistory,
            { strike: tier.strike, label: tier.label, deletedReels: deletedIds.length, at: nowMs }
          ].slice(-10)
        };
        patch.reelDupBan = appliedBan;
      }

      transaction.update(userRef, patch);
      return { deducted: deductCoins, revokedDefs: toRevoke, appliedBan, newBalance };
    });

    // 4. Record deducted reel milestone coins in wallet transaction history
    for (let i = 0; i < (outcome.revokedDefs || []).length; i++) {
      const def = outcome.revokedDefs[i];
      await addDoc(collection(db, `users/${uid}/transactions`), {
        title: `Duplicate Reels Penalty: ${def.labelEn} Revoked`,
        revokedMilestoneId: def.id,
        amount: def.coins,
        type: 'spend',
        status: 'Paid',
        isDuplicateAdjustment: true,
        timestamp: nowMs + i
      }).catch(() => {});
    }

    return { deleted: deletedIds.length, deducted: outcome.deducted, appliedBan: outcome.appliedBan };
  }

  window.vbAdminCleanSingleDupUser = (idx) => {
    if (!isAdmin()) return;
    const entry = lastDupReelScan[idx];
    if (!entry) return;
    const banTxt = entry.willTriggerBan
      ? ` + Strike ${entry.nextBanTier.strike}/4 (${entry.nextBanTier.label} Ban — No Admin Unban)`
      : '';
    const msg = `Delete ${entry.duplicates.length} duplicate reels for ${entry.name}? Remaining reels: ${entry.remainingReels}. Coin deduction: -${entry.deductCoins.toLocaleString()} 🪙${banTxt}`;
    window.openProConfirm(msg, async () => {
      document.getElementById('global-loader')?.classList.remove('hidden');
      try {
        const res = await executeDuplicateReelsPenalty(entry);
        window.showToast(`✅ Deleted ${res.deleted} dup reels${res.deducted ? `, -${res.deducted} 🪙` : ''}${res.appliedBan ? `, Strike ${res.appliedBan.strike}/4 applied` : ''}!`);
        await window.vbAdminScanDuplicateReels();
      } catch (e) {
        console.error(e);
        window.showToast('❌ Cleanup failed. Check Firestore rules.');
      } finally {
        document.getElementById('global-loader')?.classList.add('hidden');
      }
    });
  };

  window.vbAdminCleanAllDupReels = () => {
    if (!isAdmin() || !lastDupReelScan.length) return;
    const totalDups = lastDupReelScan.reduce((s, a) => s + a.duplicates.length, 0);
    window.openProConfirm(`Delete ${totalDups} duplicate reels across ${lastDupReelScan.length} users, deduct revoked milestone coins & apply Auto Anti-Ban?`, async () => {
      document.getElementById('global-loader')?.classList.remove('hidden');
      let done = 0;
      for (const entry of lastDupReelScan) {
        try {
          await executeDuplicateReelsPenalty(entry);
          done++;
        } catch (e) { console.warn('Dup reel cleanup error for', entry.uid, e); }
      }
      document.getElementById('global-loader')?.classList.add('hidden');
      window.showToast(`✅ Cleaned duplicate reels for ${done}/${lastDupReelScan.length} users!`);
      await window.vbAdminScanDuplicateReels();
    });
  };

  /* =========================================================
     7. ADMIN PANEL TABS: 🛡️ AUDIT & FIX + 🎬 DUP REELS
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
        ${actionable.some(a => a.hasAnyAction) ? `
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
        audits.push(analyzeUserAudit(
          uid,
          uData,
          txDocs,
          postCountMap.get(uid) || 0,
          reelCountMap.get(uid) || 0,
          wdByUser.get(uid) || []
        ));
      }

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
        } catch (e) { console.warn('Fix skipped for', a.uid, e); }
      }
      document.getElementById('global-loader')?.classList.add('hidden');
      window.showToast(`✅ Safely fixed ${done}/${targets.length} users!`);
      await window.vbAdminScanAllUsersAudit();
    });
  };

  function injectAdminAuditAndDupTabs() {
    const tabs = document.querySelector('#admin-panel-page > div[style*="display:flex;flex-wrap:wrap;gap:10px"]');
    const panel = document.getElementById('admin-panel-page');
    if (!tabs || !panel) return;

    if (!document.getElementById('btn-admin-audit')) {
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
    }

    if (!document.getElementById('btn-admin-dupreels')) {
      const btn2 = document.createElement('button');
      btn2.id = 'btn-admin-dupreels';
      btn2.className = 'action-btn';
      btn2.innerHTML = '<i class="fa-solid fa-clone" style="color:#dc2626;"></i> Dup Reels';
      btn2.onclick = () => window.showAdminSection('dupreels');
      tabs.appendChild(btn2);

      const sec2 = document.createElement('div');
      sec2.id = 'admin-sec-dupreels';
      sec2.className = 'admin-sec';
      sec2.style.cssText = 'display:none;padding:16px;';
      sec2.innerHTML = `
        <div class="vb-admin-card">
          <h3 style="margin-bottom:8px;color:#1c1710;">
            <i class="fa-solid fa-clone" style="color:#dc2626;"></i> Duplicate Reels Scanner &amp; Auto Anti-Ban
          </h3>
          <p style="font-size:12px;color:#64748b;line-height:1.55;margin-bottom:12px;">
            <b>Reels Only (Posts excluded):</b> Compares reel thumbnails visually, deletes duplicates, revokes &amp; deducts claimed Reel Milestone coins if count drops below target (e.g. 50 → 44 deducts 6,000 🪙), and applies progressive Anti-Ban (<b>24h → 3d → 7d → Permanent</b>) with <b>NO Admin Unban</b>.
          </p>
          <button type="button" class="publish-btn" onclick="window.vbAdminScanDuplicateReels()">
            <i class="fa-solid fa-magnifying-glass"></i> Scan Duplicate Reels (Preview First)
          </button>
        </div>
        <div id="vb-admin-dupreels-results"></div>`;
      panel.appendChild(sec2);
    }

    if (typeof window.showAdminSection === 'function' && !window.showAdminSection._vbWrappedAuditDup) {
      const origShow = window.showAdminSection;
      const wrapped = (s) => {
        const auditSec = document.getElementById('admin-sec-audit');
        const auditBtn = document.getElementById('btn-admin-audit');
        const dupSec = document.getElementById('admin-sec-dupreels');
        const dupBtn = document.getElementById('btn-admin-dupreels');

        if (s === 'audit' || s === 'dupreels') {
          document.querySelectorAll('.admin-sec').forEach(x => x.style.display = 'none');
          document.querySelectorAll('#admin-panel-page .action-btn').forEach(x => x.classList.remove('primary'));
          if (s === 'audit' && auditSec && auditBtn) {
            auditSec.style.display = 'block';
            auditBtn.classList.add('primary');
          } else if (s === 'dupreels' && dupSec && dupBtn) {
            dupSec.style.display = 'block';
            dupBtn.classList.add('primary');
          }
        } else {
          if (auditSec) auditSec.style.display = 'none';
          if (auditBtn) auditBtn.classList.remove('primary');
          if (dupSec) dupSec.style.display = 'none';
          if (dupBtn) dupBtn.classList.remove('primary');
          origShow(s);
        }
      };
      wrapped._vbWrappedAuditDup = true;
      window.showAdminSection = wrapped;
    }
  }

  bindSafeWithdrawForm();
  injectAdminAuditAndDupTabs();
  new MutationObserver(() => {
    bindSafeWithdrawForm();
    injectAdminAuditAndDupTabs();
  }).observe(document.body, { childList: true, subtree: true });

  onAuthStateChanged(auth, (user) => {
    if (user) {
      startBanWatcher(user);
      window.vbLoadCreatorMilestones(true);
    } else {
      stopBanWatcher();
      safeCmState = null;
      safeClaimedSet = new Set();
      safeRevokedReelSet = new Set();
      window.vbStopMilestoneTicker();
    }
  });
})();
