// ==========================================
// VIBELY — COMPLETE APPLICATION LOGIC (app.js — V10 Auto Floating Coins & Full Music List)
// ==========================================

// ==========================================
// GOLPO — Play Store Compliant Social App
// UPI/Paid features REMOVED. Ad-based free model.
// ==========================================
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, createUserWithEmailAndPassword, onAuthStateChanged, signOut, deleteUser } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import { getFirestore, enableIndexedDbPersistence, collection, addDoc, serverTimestamp, onSnapshot, query, orderBy, setDoc, doc, updateDoc, deleteDoc, arrayUnion, arrayRemove, getDoc, where, getDocs, limit, startAfter, increment, runTransaction } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

// ---------- Cloudinary ----------
window.CLOUDINARY_CONFIG = {
  postStory: { cloudName: 'jpkp0bd0', uploadPreset: 'Insta Story' },
  reel: { cloudName: 'dzt2shn4m', uploadPreset: 'Instaastory' }
};

// LAUNCH CHECKLIST: publish the privacy policy on your own public HTTPS website
// and replace this placeholder with the final URL in Play Console and app links.
// Do not submit while the public URL is missing or inaccessible.
const PUBLIC_PRIVACY_POLICY_URL = "https://sites.google.com/view/golpo-privacy-policy/%E0%A6%B9%E0%A6%AE";

// ---------- Firebase ----------
const firebaseConfig = {
  apiKey: "AIzaSyD5ZsNOaprK3pJafOmRZYbC-s-HLAK-Msg",
  authDomain: "insta-story-da3ac.firebaseapp.com",
  projectId: "insta-story-da3ac",
  storageBucket: "insta-story-da3ac.firebasestorage.app",
  messagingSenderId: "65354990535",
  appId: "1:65354990535:web:f8ae3a7a51ff929f108fe2"
};
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
enableIndexedDbPersistence(db).catch(()=>{});

// ==========================================
// V5 SECURITY (XSS SANITIZATION) & FIRESTORE QUOTA PROTECTION
// ==========================================
function vbEsc(s){
  return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function vbSafeUrl(url, fallback = ''){
  const raw = String(url || '').trim();
  if(!raw) return fallback;
  if(/^(https?:\/\/|blob:|data:image\/)/i.test(raw)) return vbEsc(raw);
  return fallback;
}
window.vbEsc = vbEsc;
window.vbSafeUrl = vbSafeUrl;

// Safe numeric coercion (handles numeric strings like "500" safely)
function vbToNum(v, fallback = 0){
  if(v === undefined || v === null || v === '') return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}
window.vbToNum = vbToNum;

// Shared own-user doc cache (collapses startup getDoc calls into 1 read)
let _vbOwnDocCache = { uid: null, data: null, ts: 0, inflight: null };
window.vbGetOwnUserData = async (uid, force = false) => {
  if(!uid) return null;
  const now = Date.now();
  if(!force && _vbOwnDocCache.uid === uid && _vbOwnDocCache.data && (now - _vbOwnDocCache.ts) < 30000){
    return _vbOwnDocCache.data;
  }
  if(!force && _vbOwnDocCache.inflight && _vbOwnDocCache.uid === uid){
    return _vbOwnDocCache.inflight;
  }
  _vbOwnDocCache.uid = uid;
  _vbOwnDocCache.inflight = getDoc(doc(db, "users", uid)).then(snap => {
    const d = snap.exists() ? (snap.data() || {}) : null;
    _vbOwnDocCache = { uid, data: d, ts: Date.now(), inflight: null };
    return d;
  }).catch(() => {
    _vbOwnDocCache.inflight = null;
    return _vbOwnDocCache.data;
  });
  return _vbOwnDocCache.inflight;
};

// On-demand single-user lookup with local cache (avoids N+1 getDoc loops)
const _vbMissingUserInflight = new Map();
window.vbEnsureUserLoaded = async (uid) => {
  if(!uid) return { uid: '', name: 'User', avatar: 'https://picsum.photos/100' };
  const found = (window.allUsers || []).find(u => (u.uid || u.id) === uid);
  if(found) return found;
  if(_vbMissingUserInflight.has(uid)) return _vbMissingUserInflight.get(uid);
  const p = getDoc(doc(db, "users", uid)).then(snap => {
    _vbMissingUserInflight.delete(uid);
    if(snap.exists()){
      const u = { id: snap.id, uid: snap.id, ...snap.data() };
      if(!u.isDeleted && !(window.allUsers || []).some(x => (x.uid || x.id) === uid)){
        allUsers.push(u);
        window.allUsers = allUsers;
      }
      return u;
    }
    return { uid, name: 'User', avatar: 'https://picsum.photos/100' };
  }).catch(() => {
    _vbMissingUserInflight.delete(uid);
    return { uid, name: 'User', avatar: 'https://picsum.photos/100' };
  });
  _vbMissingUserInflight.set(uid, p);
  return p;
};

// Persistent post-view deduplication (prevents repeat view writes on app reload)
function vbHasCountedPostView(pid){
  try{
    const arr = JSON.parse(localStorage.getItem('vb_counted_views_v1') || '[]');
    return Array.isArray(arr) && arr.includes(pid);
  }catch(e){ return false; }
}
function vbMarkCountedPostView(pid){
  try{
    const arr = JSON.parse(localStorage.getItem('vb_counted_views_v1') || '[]');
    if(!arr.includes(pid)){
      arr.push(pid);
      localStorage.setItem('vb_counted_views_v1', JSON.stringify(arr.slice(-500)));
    }
  }catch(e){}
}

// ==========================================
// STATE
// ==========================================
let currentUser=null, allUsers=[], allPosts=[], groupedStories={}, myActiveStories=[];
window.allPosts=allPosts;
let viewedStories={};
let activeStoryUser=null;
let unreadNotifCount=0;
const POST_PAGE_SIZE=10, REEL_PAGE_SIZE=10;
let lastVisiblePost=null, isLoadingPosts=false, hasMorePosts=true;
window._vbLastVisibleReel=null;
window._vbHasMoreReels=true;
window._vbIsLoadingReels=false;
window.viewedPostsSession=new Set();
// Per-user feed exposure history: repeated items remain available but gradually rank lower.
window.feedSeenThisSession=window.feedSeenThisSession||new Set();
window.getFeedExposureCount=function(type,id){
  try{return Number(JSON.parse(localStorage.getItem(`golpo_feed_seen_${currentUser?.uid||"guest"}`)||"{}")[`${type}:${id}`]||0);}catch(e){return 0;}
};
window.markFeedExposure=function(type,id){
  if(!id) return;
  const key=`${type}:${id}`;
  if(window.feedSeenThisSession.has(key)) return;
  window.feedSeenThisSession.add(key);
  try{
    const storeKey=`golpo_feed_seen_${currentUser?.uid||"guest"}`;
    const data=JSON.parse(localStorage.getItem(storeKey)||"{}");
    data[key]=Math.min(3,Number(data[key]||0)+1);
    localStorage.setItem(storeKey,JSON.stringify(data));
  }catch(e){}
};
function feedTimestamp(item){const t=item?.timestamp;return t?.toMillis?t.toMillis():(typeof t==='number'?t:(t?.seconds?t.seconds*1000:0));}
function sortFreshFeed(items,type){
  return [...items].sort((a,b)=>{
    const ta=feedTimestamp(a),tb=feedTimestamp(b);
    if(tb!==ta) return tb-ta; // newest content always first
    return window.getFeedExposureCount(type,a.id)-window.getFeedExposureCount(type,b.id);
  });
}
let selMusicUrl=null, selMusicName="", selAudioFile=null, previewAudioObj=null, libraryAuditionAudio=null, libraryAuditionBtn=null, _storyAudioObj=null;
window.upType='';
let selFile=null;
let currentProfileViewUid=null;
let actComId=null, actComOwn=null;
let actChatU=null, chatUnsub=null;
let actStoryU=null, actStoryIdx=0, stTime, isMySt=false, actStArr=[];
let postToShare=null, shareMediaType='post';
let touchstartX=0, touchendX=0;
window.isReelsMuted=false;
window.allReelsGlobal=[];
window.globalProfileUid=null;

// Report state
let reportTargetType=null, reportTargetId=null, reportTargetOwner=null, selectedReportReason=null;

// Admin-managed music sources. Legacy tracks are read from Firestore.
let cloudMusicLibrary = [];
const LEGACY_MUSIC_COLLECTIONS = ['music','songs','music_library','admin_music','musicLibrary','musicTracks','adminMusic','tracks','audio','audios','admin_songs','adminSongs','sounds','bgm','library','musicList','songList','cloudMusic','cloud_music','app_music','appMusic','uploaded_music','audioLibrary','audio_library'];
function isVideoMediaUrl(url){
  if(!url) return false;
  return /\.(mp4|webm|mov|m4v|3gp|mkv)(\?|$)/i.test(url) || /\/video\/upload\//i.test(url) || /workers\.dev\/v\//i.test(url);
}
function isVideoFile(file){
  if(!file) return false;
  if(file.type && file.type.startsWith('video/')) return true;
  return /\.(mp4|webm|mov|m4v|3gp|mkv|avi|ogg|mpeg|mpg)$/i.test(file.name || '');
}
function optimizeCloudinaryUrl(url, kind='image'){
  if(!url || typeof url !== 'string' || !url.includes('res.cloudinary.com') || !url.includes('/upload/')) return url;
  if(/\/upload\/(f_auto|q_auto|w_)/i.test(url)) return url;
  const transform = kind === 'video' ? 'f_auto,q_auto:eco,w_720,c_limit' : (kind === 'avatar' ? 'f_auto,q_auto:good,w_512,c_limit' : 'f_auto,q_auto:eco,w_1080,c_limit');
  return url.replace('/upload/', `/upload/${transform}/`);
}


// ==========================================
// GLOBAL SINGLE-AUDIO GUARD & NATIVE LAYER ISOLATION
// ==========================================
window._vbActiveJsAudio = null;

window.vbHasBlockingOverlay = () => {
  const anyModalOpen = Array.from(document.querySelectorAll('.modal-overlay')).some(m => !m.classList.contains('hidden'));
  const walletOpen = document.getElementById('ultra-wallet-page')?.classList.contains('show');
  const storyOpen = !document.getElementById('story-viewer')?.classList.contains('hidden');
  const offlineOpen = document.getElementById('offline-screen')?.classList.contains('show');
  const shutdownOpen = document.getElementById('maintenance-screen')?.classList.contains('show');
  return !!(anyModalOpen || walletOpen || storyOpen || offlineOpen || shutdownOpen);
};

window.vbStopAllMedia = (exceptEl = null, opts = {}) => {
  const keepMutedVideos = !!opts.keepMutedVideos;
  document.querySelectorAll('audio, video').forEach(m => {
    if(m === exceptEl) return;
    if(keepMutedVideos && m.tagName === 'VIDEO' && m.muted) return;
    if(!m.paused){
      try{ m.pause(); }catch(e){}
    }
    if(m.id && m.id.startsWith('post-audio-')){
      const b = document.getElementById(m.id.replace('post-audio-', 'audio-btn-'));
      if(b){ b.innerHTML = '<i class="fas fa-volume-mute"></i>'; b.classList.remove('playing'); }
    }
    if(m.id === 'pv-audio'){
      const pb = document.getElementById('pv-audio-btn');
      if(pb){ pb.innerHTML = '<i class="fas fa-volume-mute"></i>'; pb.classList.remove('playing'); }
    }
  });
  // Also mute home-feed reel preview buttons if another audio takes focus
  if(!keepMutedVideos || (exceptEl && (!exceptEl.classList || !exceptEl.classList.contains('home-reel-video')))){
    document.querySelectorAll('.home-reel-video').forEach(v => {
      if(v !== exceptEl && !v.muted){
        v.muted = true;
        const btn = v.parentElement?.querySelector('button[aria-label="Reel sound"]');
        if(btn) btn.innerHTML = '<i class="fa-solid fa-volume-xmark"></i>';
      }
    });
  }
  // Stop off-DOM JS Audio instances (previewAudioObj / libraryAuditionAudio / active)
  [previewAudioObj, libraryAuditionAudio, _storyAudioObj, window._vbActiveJsAudio].forEach(aud => {
    if(aud && aud !== exceptEl){
      try{ if(!aud.paused) aud.pause(); }catch(e){}
    }
  });
  if(libraryAuditionBtn && libraryAuditionAudio !== exceptEl){
    libraryAuditionBtn.classList.remove('playing');
    libraryAuditionBtn.innerHTML = '<i class="fas fa-play"></i>';
  }
};

window.vbPlayJsAudio = (audioObj) => {
  if(!audioObj) return Promise.resolve();
  window.vbStopAllMedia(audioObj, { keepMutedVideos: true });
  window._vbActiveJsAudio = audioObj;
  return audioObj.play().catch(()=>{});
};

// Capture-phase guard: whenever ANY DOM audio or unmuted video starts playing, pause every other audio immediately
document.addEventListener('play', (e) => {
  const el = e.target;
  if(!el) return;
  if(el.tagName === 'AUDIO' || (el.tagName === 'VIDEO' && !el.muted)){
    window.vbStopAllMedia(el, { keepMutedVideos: true });
  }
}, true);

// Native scroll-lock & stacked modal isolation
window.vbSyncNativeLayerLock = () => {
  const openModals = Array.from(document.querySelectorAll('.modal-overlay')).filter(m => !m.classList.contains('hidden'));
  const walletOpen = !!document.getElementById('ultra-wallet-page')?.classList.contains('show');
  const storyOpen = !document.getElementById('story-viewer')?.classList.contains('hidden');
  const offlineOpen = !!document.getElementById('offline-screen')?.classList.contains('show');
  const shutdownOpen = !!document.getElementById('maintenance-screen')?.classList.contains('show');
  const hasOverlay = openModals.length > 0 || walletOpen || storyOpen || offlineOpen || shutdownOpen;

  document.querySelectorAll('.page').forEach(p => {
    p.classList.toggle('vb-scroll-locked', hasOverlay);
  });

  // If multiple modals are stacked (e.g. music-modal or photo-crop-modal over preview-modal),
  // freeze all lower modals so ONLY the topmost modal receives scroll & touch gestures!
  if(openModals.length > 1){
    let topModal = openModals[0];
    let topZ = parseInt(getComputedStyle(topModal).zIndex, 10) || 2000;
    openModals.forEach(m => {
      const z = parseInt(getComputedStyle(m).zIndex, 10) || 2000;
      if(z >= topZ){ topZ = z; topModal = m; }
    });
    openModals.forEach(m => {
      m.classList.toggle('vb-layer-frozen', m !== topModal);
    });
  }else{
    document.querySelectorAll('.modal-overlay.vb-layer-frozen').forEach(m => m.classList.remove('vb-layer-frozen'));
  }
};

// Auto-sync native layer lock whenever modal/wallet/story classes change
const vbLayerObserver = new MutationObserver(() => window.vbSyncNativeLayerLock());
document.querySelectorAll('.modal-overlay, #ultra-wallet-page, #story-viewer, #offline-screen, #maintenance-screen').forEach(el => {
  vbLayerObserver.observe(el, { attributes: true, attributeFilter: ['class', 'style'] });
});

// ==========================================
// UTILITIES
// ==========================================
window.showToast = (msg) => {
  const c=document.getElementById('toast-container');
  const t=document.createElement('div');
  t.className='toast';
  t.innerText=msg;
  c.appendChild(t);
  setTimeout(()=>t.remove(),3000);
};

window.openProConfirm = (title,onConfirm) => {
  document.getElementById('pro-title').innerText=title;
  document.getElementById('pro-confirm-modal').classList.add('show');
  document.getElementById('pro-yes').onclick=()=>{
    document.getElementById('pro-confirm-modal').classList.remove('show');
    onConfirm();
  };
};

function formatPostDate(ts){
  if(!ts) return '';
  const d = ts.toMillis ? new Date(ts.toMillis()) : new Date(ts);
  return d.toLocaleDateString('en-US',{year:'numeric',month:'short',day:'numeric'}).toUpperCase();
}

// ==========================================
// NAVIGATION
// ==========================================
window.navigateTo = (page, targetReelId = null) => {
  // Always stop ALL running audio/video cleanly & close stray modals when switching pages
  window.vbStopAllMedia(null);
  document.querySelectorAll('.modal-overlay').forEach(m => m.classList.add('hidden'));
  if(document.getElementById('ultra-wallet-page')?.classList.contains('show')){
    document.getElementById('ultra-wallet-page').classList.remove('show');
  }
  document.querySelectorAll('.page').forEach(p=>p.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n=>n.classList.remove('active'));

  const target = document.getElementById(page+'-page');
  if(target){
    target.classList.add('active');
    if(page !== 'home' && page !== 'reels') target.scrollTop = 0;
  }
  document.getElementById('bottom-nav-bar').style.display = (page==='chat'||page==='messages'||page==='admin-panel'||page==='reels')?'none':'flex';
  const earnWidget=document.getElementById('premium-earning-widget'); if(earnWidget) earnWidget.style.display=(page==='reels')?'none':'';
  const navBtn = document.querySelector(`.nav-item[data-page="${page}"]`);
  if(navBtn) navBtn.classList.add('active');
  if(page==='profile') loadProfile();
  if(page==='messages') renderMessagesList();
  if(page==='admin-panel'){ window.loadAdminPanel(); window.showAdminSection('users'); }
  if(page==='reels') window.loadReels(targetReelId);
  if(page==='notifications'){
    localStorage.setItem('lastNotifCheck',Date.now());
    const nb=document.getElementById('notif-badge-indicator'); if(nb) nb.style.display='none';
    const topBadge=document.getElementById('top-notif-badge'); if(topBadge) topBadge.style.display='none';
    unreadNotifCount=0;
  }
  if(page==='home'){
    if(typeof window.vbFillAllAdSlots==='function' && window.vbAllAds && window.vbAllAds.length) window.vbFillAllAdSlots();
  }
  if(page==='profile') window.switchProfileTab('posts');
  window.vbSyncNativeLayerLock();
};

document.addEventListener("visibilitychange",()=>{
  if(document.hidden){
    window.vbStopAllMedia(null);
  }
});

// ==========================================
// AUTH
// ==========================================
let isLogin=true;
document.getElementById('toggle-auth').addEventListener('click',()=>{
  isLogin=!isLogin;
  document.getElementById('auth-btn').textContent=isLogin?'Log In':'Sign Up';
  document.getElementById('name-group').style.display=isLogin?'none':'block';
  document.querySelector('.toggle-auth').innerHTML=isLogin?'Don\'t have an account? <span>Sign Up</span>':'Already have an account? <span>Log In</span>';
});

document.getElementById('auth-btn').addEventListener('click',async()=>{
  const e=document.getElementById('auth-email').value.trim();
  const p=document.getElementById('auth-password').value.trim();
  const n=document.getElementById('auth-name').value.trim();
  if(!e||!p) return showToast('Enter email and password');
  document.getElementById('global-loader').classList.remove('hidden');
  try{
    if(isLogin){ await signInWithEmailAndPassword(auth,e,p); }
    else{
      if(!n) { showToast('Enter your name'); document.getElementById('global-loader').classList.add('hidden'); return; }
      const c=await createUserWithEmailAndPassword(auth,e,p);
      await setDoc(doc(db,"users",c.user.uid),{
        uid:c.user.uid,name:n,email:e,bio:"Hey there! I'm using Vibely.",
        avatar:"https://picsum.photos/200",followers:[],following:[],
        postCount:0,createdAt:serverTimestamp(),isBlocked:false,isDeleted:false
      });
    }
  }catch(err){ showToast("Authentication failed. Try again."); }
  document.getElementById('global-loader').classList.add('hidden');
});

let splashHidden = false;
function hideSplashScreen(delay = 1100){
  if(splashHidden) return;
  splashHidden = true;
  setTimeout(()=>{
    const sp = document.getElementById('splash-screen');
    if(!sp) return;
    sp.classList.add('splash-exit');
    setTimeout(()=>{ sp.style.display='none'; }, 650);
  }, delay);
}
// Safety fallback so splash screen never stays stuck even on slow/offline networks
setTimeout(()=>{ if(!splashHidden) hideSplashScreen(0); }, 5500);

onAuthStateChanged(auth,async(user)=>{
  try{
    if(user){
      let isBlockedUser = false;
      try{
        const userDocData = await window.vbGetOwnUserData(user.uid, true);
        if(userDocData && userDocData.isBlocked) isBlockedUser = true;
      }catch(docErr){ console.warn("User status check skipped:", docErr); }
      if(isBlockedUser){
        showToast("Your account has been blocked by Admin.");
        await signOut(auth);
        hideSplashScreen(500);
        return;
      }
      currentUser=user;
      allPosts=[]; window.allPosts=allPosts; lastVisiblePost=null; isLoadingPosts=false; hasMorePosts=true; window._vbLastVisibleReel=null; window._vbHasMoreReels=true; window._vbIsLoadingReels=false; window.postsListenerReady=false; window.reelsListenerReady=false;
      document.getElementById('auth-screen').classList.add('hidden');
      document.getElementById('main-app').classList.remove('hidden');
      const admBtn = document.getElementById('adminPanelBtn');
      if(admBtn){
        admBtn.style.display = vbIsAdmin() ? 'block' : 'none';
      }
      window._vbAdminLoginBypass = false;
      loadAllData();
      listenToNotifications();
    }else{
      currentUser=null;
      if(window.usersRealtimeUnsub){ window.usersRealtimeUnsub(); window.usersRealtimeUnsub=null; }
      if(chatUnsub){ chatUnsub(); chatUnsub=null; }
      if(typeof window._vbStopHistoryListener === 'function') window._vbStopHistoryListener();
      if(typeof window._vbStopNotifListener === 'function') window._vbStopNotifListener();
      if(typeof window._vbResetAlgoState === 'function') window._vbResetAlgoState();
      if(_vbStoriesRefreshTimer){ clearInterval(_vbStoriesRefreshTimer); _vbStoriesRefreshTimer=null; }
      _vbOwnDocCache = { uid: null, data: null, ts: 0, inflight: null };
      allPosts=[]; window.allPosts=allPosts; lastVisiblePost=null; hasMorePosts=true; isLoadingPosts=false;
      groupedStories={}; myActiveStories=[];
      window.allReelsGlobal=[]; window._vbLastVisibleReel=null; window._vbHasMoreReels=true; window._vbIsLoadingReels=false;
      window.vbStopAllMedia(null);
      document.querySelectorAll('.modal-overlay').forEach(m=>m.classList.add('hidden'));
      document.getElementById('ultra-wallet-page')?.classList.remove('show');
      document.getElementById('story-viewer')?.classList.add('hidden');
      document.getElementById('auth-screen').classList.remove('hidden');
      document.getElementById('main-app').classList.add('hidden');
    }
  }catch(authErr){
    console.error("Auth init error:", authErr);
    document.getElementById('auth-screen').classList.remove('hidden');
    document.getElementById('main-app').classList.add('hidden');
  }
  if(typeof window.vbApplyShutdownUI === 'function') window.vbApplyShutdownUI();
  hideSplashScreen(1100);
});

window.askLogout = () => {
  window.openProConfirm("Log Out of Vibely?",()=>signOut(auth));
};

// ==========================================
// LEGAL MODAL OPENERS (auth screen shortcut)
// ==========================================
window.openTermsFromAuth = () => { const modal = document.getElementById('terms-modal'); if (modal) { modal.classList.remove('hidden'); modal.style.display = 'flex'; modal.style.zIndex = '10050'; } else { showToast('Terms of Service is temporarily unavailable.'); } };
window.openPrivacyFromAuth = () => window.open('https://sites.google.com/view/golpo-privacy-policy/%E0%A6%B9%E0%A6%AE', '_blank', 'noopener,noreferrer');

// ==========================================
// DATA LOADING
// ==========================================
function vbShowHomeBottomLoader(show){
  const feed = document.getElementById('home-feed');
  if(!feed) return;
  let el = document.getElementById('vb-home-more-loader');
  if(show){
    if(!el){
      el = document.createElement('div');
      el.id = 'vb-home-more-loader';
      el.style.cssText = 'display:flex;align-items:center;justify-content:center;gap:8px;padding:18px 12px;color:#b8860b;font-size:12px;font-weight:600;';
      el.innerHTML = '<div class="spinner" style="width:20px;height:20px;border-width:2.5px;margin:0;"></div><span>Loading next 10 posts...</span>';
      feed.appendChild(el);
    }
  } else if(el){
    el.remove();
  }
}

async function loadPostsPagination(appendOnly = false){
  if(isLoadingPosts) return;
  if(!hasMorePosts){
    if(appendOnly && typeof window._vbAppendHomeRecycledBatch === 'function'){
      window._vbAppendHomeRecycledBatch();
    }
    return;
  }
  isLoadingPosts = true;
  if(appendOnly) vbShowHomeBottomLoader(true);
  try{
    const newlyAddedPosts = [];
    const maxPages = 5; // Fetch 10 first; scan up to 5 batches (50 posts) if 20+ consecutive posts were liked
    for(let attempt = 0; attempt < maxPages && hasMorePosts; attempt++){
      let postQuery = lastVisiblePost
        ? query(collection(db, "posts"), orderBy("timestamp", "desc"), startAfter(lastVisiblePost), limit(POST_PAGE_SIZE))
        : query(collection(db, "posts"), orderBy("timestamp", "desc"), limit(POST_PAGE_SIZE));
      const snap = await getDocs(postQuery);
      if(snap.empty){
        hasMorePosts = false;
        break;
      }
      lastVisiblePost = snap.docs[snap.docs.length - 1];
      if(snap.size < POST_PAGE_SIZE) hasMorePosts = false;
      snap.forEach(d => {
        const item = { id: d.id, ...d.data() };
        if(!allPosts.some(p => p.id === item.id)){
          allPosts.push(item);
          newlyAddedPosts.push(item);
        }
      });
      const eligibleCount = newlyAddedPosts.filter(p => {
        if(!currentUser) return true;
        if(typeof window.vbIsFeedItemLiked === 'function') return !window.vbIsFeedItemLiked('post', p);
        return !(Array.isArray(p.likes) && p.likes.includes(currentUser.uid));
      }).length;
      if(eligibleCount >= 4) break;
    }

    let newlyAddedReels = [];
    if(appendOnly && window._vbHasMoreReels && typeof window.vbLoadMoreReelsBatch === 'function'){
      newlyAddedReels = await window.vbLoadMoreReelsBatch();
    }

    vbShowHomeBottomLoader(false);
    if(appendOnly && typeof window._vbAppendHomePostsBatch === 'function'){
      const appended = window._vbAppendHomePostsBatch(newlyAddedPosts, newlyAddedReels);
      if(!appended && !hasMorePosts && typeof window._vbAppendHomeRecycledBatch === 'function'){
        window._vbAppendHomeRecycledBatch();
      }
    } else {
      await renderHomeFeed();
    }
  }catch(err){
    console.warn("Posts pagination error:", err);
    vbShowHomeBottomLoader(false);
  }finally{
    document.getElementById('global-loader').classList.add('hidden');
    isLoadingPosts = false;
  }
}

let _homeScrollTick = false;
const _homePageScroller = document.getElementById('home-page');
if(_homePageScroller){
  _homePageScroller.addEventListener('scroll', ()=>{
    if(_homeScrollTick) return;
    _homeScrollTick = true;
    requestAnimationFrame(()=>{
      _homeScrollTick = false;
      if(_homePageScroller.classList.contains('active') &&
         _homePageScroller.scrollTop + _homePageScroller.clientHeight >= _homePageScroller.scrollHeight - 420){
        loadPostsPagination(true);
      }
    });
  }, { passive: true });
}

let _vbLastServerRefreshTs = 0;
let _vbStoriesRefreshTimer = null;

window.vbRefreshStoriesFromServer = async () => {
  if(!currentUser) return;
  try{
    let snap;
    try{
      snap = await getDocs(query(collection(db, "stories"), where("expiresAt", ">", new Date()), limit(60)));
    }catch(qErr){
      snap = await getDocs(query(collection(db, "stories"), limit(60)));
    }
    const now = Date.now();
    groupedStories = {};
    myActiveStories = [];
    snap.forEach(docData => {
      const data = { id: docData.id, ...docData.data() };
      const expMs = data.expiresAt?.toMillis ? data.expiresAt.toMillis() : (data.expiresAt ? new Date(data.expiresAt).getTime() : 0);
      if(expMs > now){
        if(data.uid === currentUser.uid) myActiveStories.push(data);
        else{
          if(!groupedStories[data.uid]) groupedStories[data.uid] = [];
          groupedStories[data.uid].push(data);
        }
      }
    });
    const byStoryTime = (a,b) => (a.timestamp?.toMillis?.()||Number(a.timestamp)||0) - (b.timestamp?.toMillis?.()||Number(b.timestamp)||0);
    myActiveStories.sort(byStoryTime);
    Object.keys(groupedStories).forEach(key => { groupedStories[key].sort(byStoryTime); });
    renderStoryBar();
  }catch(e){
    console.warn("Stories load skipped:", e);
  }
};

window.vbRefreshReelsFromServer = async (reset = true) => {
  try{
    let snap;
    let usedOrderBy = true;
    try{
      snap = await getDocs(query(collection(db, "reels"), orderBy("timestamp", "desc"), limit(REEL_PAGE_SIZE)));
    }catch(qErr){
      usedOrderBy = false;
      snap = await getDocs(query(collection(db, "reels"), limit(REEL_PAGE_SIZE)));
    }
    const latest = [];
    snap.forEach(reelDoc => latest.push({ id: reelDoc.id, ...reelDoc.data() }));
    window.reelsListenerReady = true;
    window._vbReelsOrderFallback = !usedOrderBy;
    window._vbLastVisibleReel = snap.empty ? null : snap.docs[snap.docs.length - 1];
    window._vbHasMoreReels = snap.size === REEL_PAGE_SIZE;
    if(reset){
      window.allReelsGlobal = latest;
    } else {
      latest.forEach(item => {
        const idx = (window.allReelsGlobal || []).findIndex(x => x.id === item.id);
        if(idx >= 0) window.allReelsGlobal[idx] = { ...window.allReelsGlobal[idx], ...item };
        else window.allReelsGlobal.push(item);
      });
      window.allReelsGlobal.sort((a, b) => feedTimestamp(b) - feedTimestamp(a));
    }
    return latest;
  }catch(e){
    console.warn("Reels load skipped:", e);
    return [];
  }
};

window.vbLoadMoreReelsBatch = async () => {
  if(window._vbIsLoadingReels || !window._vbHasMoreReels) return [];
  if(!window._vbLastVisibleReel){
    return await window.vbRefreshReelsFromServer(true);
  }
  window._vbIsLoadingReels = true;
  try{
    const qReels = window._vbReelsOrderFallback
      ? query(collection(db, "reels"), startAfter(window._vbLastVisibleReel), limit(REEL_PAGE_SIZE))
      : query(collection(db, "reels"), orderBy("timestamp", "desc"), startAfter(window._vbLastVisibleReel), limit(REEL_PAGE_SIZE));
    const snap = await getDocs(qReels);
    window._vbLastReelsNetError = 0;
    if(snap.empty){
      window._vbHasMoreReels = false;
      return [];
    }
    window._vbLastVisibleReel = snap.docs[snap.docs.length - 1];
    if(snap.size < REEL_PAGE_SIZE) window._vbHasMoreReels = false;
    const added = [];
    if(!Array.isArray(window.allReelsGlobal)) window.allReelsGlobal = [];
    snap.forEach(reelDoc => {
      const item = { id: reelDoc.id, ...reelDoc.data() };
      if(!window.allReelsGlobal.some(r => r.id === item.id)){
        window.allReelsGlobal.push(item);
        added.push(item);
      }
    });
    return added;
  }catch(e){
    console.warn("Load more reels skipped (will retry on next swipe/online):", e);
    window._vbLastReelsNetError = Date.now();
    return [];
  }finally{
    window._vbIsLoadingReels = false;
  }
};

window.vbRefreshUsersDirectory = async (force = false) => {
  const CACHE_KEY = 'vb_users_dir_cache_v1';
  const CACHE_TTL_MS = 60 * 1000; // 60s cache keeps follow/active state fresh while saving reads
  try{
    if(!force){
      const raw = localStorage.getItem(CACHE_KEY);
      if(raw){
        const parsed = JSON.parse(raw);
        if(parsed && Array.isArray(parsed.users) && parsed.users.length > 0 && (Date.now() - Number(parsed.ts || 0)) < CACHE_TTL_MS){
          allUsers = parsed.users;
          if(currentUser && _vbOwnDocCache.uid === currentUser.uid && _vbOwnDocCache.data){
            const liveMy = { id: currentUser.uid, uid: currentUser.uid, ..._vbOwnDocCache.data };
            const mIdx = allUsers.findIndex(u => (u.uid || u.id) === currentUser.uid);
            if(mIdx >= 0) allUsers[mIdx] = { ...allUsers[mIdx], ...liveMy };
            else allUsers.push(liveMy);
          }
          window.allUsers = allUsers;
          const myUsr = allUsers.find(u => (u.uid || u.id) === currentUser?.uid);
          if(myUsr && myUsr.avatar){
            const cAvatar = document.getElementById('my-comment-avatar');
            if(cAvatar && cAvatar.src !== myUsr.avatar) cAvatar.src = myUsr.avatar;
          }
          return;
        }
      }
    }
    const snap = await getDocs(query(collection(db, "users"), limit(120)));
    allUsers = [];
    snap.forEach(userDoc => {
      const u = { id: userDoc.id, uid: userDoc.id, ...userDoc.data() };
      if(!u.isDeleted) allUsers.push(u);
    });
    if(currentUser && _vbOwnDocCache.uid === currentUser.uid && _vbOwnDocCache.data){
      const liveMy = { id: currentUser.uid, uid: currentUser.uid, ..._vbOwnDocCache.data };
      const mIdx = allUsers.findIndex(u => (u.uid || u.id) === currentUser.uid);
      if(mIdx >= 0) allUsers[mIdx] = { ...allUsers[mIdx], ...liveMy };
      else allUsers.push(liveMy);
    }
    window.allUsers = allUsers;
    try{
      const lite = allUsers.map(u => ({
        id: u.id, uid: u.uid, name: u.name || 'User', avatar: u.avatar || 'https://picsum.photos/100',
        bio: u.bio || '', followers: Array.isArray(u.followers) ? u.followers : [],
        following: Array.isArray(u.following) ? u.following : [],
        blockedUsers: Array.isArray(u.blockedUsers) ? u.blockedUsers : [],
        closeFriends: Array.isArray(u.closeFriends) ? u.closeFriends : [],
        verificationStatus: u.verificationStatus || 'none',
        activeNote: u.activeNote || null,
        lastActiveAt: u.lastActiveAt || 0,
        postCount: u.postCount || 0
      }));
      localStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), users: lite }));
    }catch(ce){}
    const myUsr = allUsers.find(u => (u.uid || u.id) === currentUser?.uid);
    if(myUsr && myUsr.avatar){
      const cAvatar = document.getElementById('my-comment-avatar');
      if(cAvatar && cAvatar.src !== myUsr.avatar) cAvatar.src = myUsr.avatar;
    }
  }catch(e){
    console.warn("Users directory load skipped:", e);
  }
};

// Pull-to-Refresh server sync (Batch-of-10 + 45s throttle to protect Firestore daily quota)
window.vbRefreshFeedFromServer = async (force = false) => {
  if(!currentUser) return false;
  const now = Date.now();
  if(!force && (now - _vbLastServerRefreshTs) < 45000){
    if(typeof window.vbFillAllAdSlots === 'function') window.vbFillAllAdSlots();
    return false;
  }
  _vbLastServerRefreshTs = now;
  try{
    const [postSnap] = await Promise.all([
      getDocs(query(collection(db, "posts"), orderBy("timestamp", "desc"), limit(POST_PAGE_SIZE))),
      window.vbRefreshReelsFromServer(true),
      window.vbRefreshStoriesFromServer()
    ]);
    if(postSnap && !postSnap.empty){
      lastVisiblePost = postSnap.docs[postSnap.docs.length - 1];
      hasMorePosts = postSnap.size === POST_PAGE_SIZE;
      const freshPosts = [];
      postSnap.forEach(d => freshPosts.push({ id: d.id, ...d.data() }));
      allPosts = freshPosts;
      window.allPosts = allPosts;
    }
    renderHomeFeed();
    return true;
  }catch(e){
    console.warn("Feed refresh skipped:", e);
    return false;
  }
};

function loadAllData(){
  document.getElementById('global-loader').classList.remove('hidden');
  document.getElementById('loader-text').innerText="Loading Feed...";
  if(typeof vbLoadAds === 'function') vbLoadAds();

  if(window.usersRealtimeUnsub){ window.usersRealtimeUnsub(); window.usersRealtimeUnsub = null; }
  if(window.postsRealtimeUnsub){ window.postsRealtimeUnsub(); window.postsRealtimeUnsub = null; }
  if(window.reelsRealtimeUnsub){ window.reelsRealtimeUnsub(); window.reelsRealtimeUnsub = null; }
  if(_vbStoriesRefreshTimer){ clearInterval(_vbStoriesRefreshTimer); _vbStoriesRefreshTimer = null; }

  // 1. SINGLE consolidated real-time listener on current user's own doc
  //    (feeds cache, wallet, saved items, follow-back UI, notifications UI & Algorithm Push bridge!)
  if(currentUser){
    window.usersRealtimeUnsub = onSnapshot(doc(db, "users", currentUser.uid), (snap) => {
      if(!snap.exists()) return;
      const myData = { id: snap.id, uid: snap.id, ...snap.data() };
      _vbOwnDocCache = { uid: snap.id, data: myData, ts: Date.now(), inflight: null };
      const idx = allUsers.findIndex(u => (u.uid || u.id) === snap.id);
      if(idx >= 0) allUsers[idx] = { ...allUsers[idx], ...myData };
      else allUsers.push(myData);
      window.allUsers = allUsers;
      if(myData.avatar){
        const cAvatar = document.getElementById('my-comment-avatar');
        if(cAvatar && cAvatar.src !== myData.avatar) cAvatar.src = myData.avatar;
      }
      if(myData.isBlocked){
        showToast("Your account has been blocked by Admin.");
        signOut(auth).catch(()=>{});
        return;
      }
      if(typeof window.vbSyncWalletFromUserDoc === 'function') window.vbSyncWalletFromUserDoc(myData);
      if(typeof window.vbHydrateSavedFromUserDoc === 'function') window.vbHydrateSavedFromUserDoc(myData);
      if(typeof window._vbHandleAlgoUserData === 'function') window._vbHandleAlgoUserData(myData);
      if(typeof window.vbRenderNotifications === 'function' && document.getElementById('notifications-page')?.classList.contains('active')){
        window.vbRenderNotifications();
      }
      if(typeof window.vbRefreshProfileFollowBtn === 'function') window.vbRefreshProfileFollowBtn();
    }, (err) => console.warn("Own user listener:", err));
  }

  // 2. Single batched initial load (Quota-Safe V6: Cached Users + 10 Posts + 10 Reels + Active Stories)
  _vbLastServerRefreshTs = Date.now();
  Promise.allSettled([
    window.vbRefreshUsersDirectory(),
    window.vbRefreshReelsFromServer(),
    window.vbRefreshStoriesFromServer()
  ]).then(async () => {
    window.postsListenerReady = true;
    await loadPostsPagination();
    renderStoryBar();
    document.getElementById('global-loader').classList.add('hidden');
  }).catch(() => {
    document.getElementById('global-loader').classList.add('hidden');
  });

  // 3. Lightweight story refresh every 5 minutes while app is in foreground
  _vbStoriesRefreshTimer = setInterval(() => {
    if(!document.hidden && currentUser) window.vbRefreshStoriesFromServer();
  }, 300000);
}

async function sendNotification(toUid,type,postId=null,extra={}){
  if(!currentUser || !toUid || toUid===currentUser.uid) return;
  if(typeof window.vbSendNotif === 'function'){
    return window.vbSendNotif(toUid,type,postId,extra);
  }
  await addDoc(collection(db,'notifications'),{
    fromUid:currentUser.uid,toUid:toUid,type:type,postId:postId,timestamp:Date.now()
  });
}

function listenToNotifications(){
  if(typeof window.vbStartFixedNotifications === 'function' && currentUser){
    window.vbStartFixedNotifications(currentUser);
  }
}

// ==========================================
// FEED RENDER
// ==========================================
function attachDoubleTapLike(wrap,post){
  let lastT=0;
  wrap.addEventListener('click',(e)=>{
    if(e.target.closest('.audio-toggle-btn')) return;
    const now=Date.now();
    if(now-lastT<300){
      const isCurrentlyLiked = post.likes && post.likes.includes(currentUser.uid);
      const r=wrap.getBoundingClientRect();
      const h=document.createElement('div');
      h.className='like-animation';
      h.innerHTML=`<svg width="80" height="80" viewBox="0 0 24 24" fill="#ef4444" xmlns="http://www.w3.org/2000/svg"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>`;
      h.style.left=(e.clientX-r.left)+'px';
      h.style.top=(e.clientY-r.top)+'px';
      wrap.appendChild(h);
      setTimeout(()=>h.remove(),600);
      if(!isCurrentlyLiked) window.togglePostLike(post.id,post.uid,false);
    }
    lastT=now;
  });
}

function getMixedFeed(){
  if(!currentUser) return allPosts;
  const myUserObj = allUsers.find(u=>u.uid===currentUser.uid);
  const myFollowing = myUserObj?(myUserObj.following||[]):[];
  let followed=[],others=[];
  allPosts.forEach(p=>{
    if(myFollowing.includes(p.uid)||p.uid===currentUser.uid) followed.push(p);
    else others.push(p);
  });
  const sortFn=(a,b)=>{
    let ta=a.timestamp?.toMillis?a.timestamp.toMillis():(a.timestamp||0);
    let tb=b.timestamp?.toMillis?b.timestamp.toMillis():(b.timestamp||0);
    return tb-ta;
  };
  followed.sort(sortFn);
  others.sort(sortFn);
  let mixed=[],fIdx=0,oIdx=0,lastUid=null;
  while(fIdx<followed.length||oIdx<others.length){
    let candidate=null;
    if(fIdx<followed.length && followed[fIdx].uid!==lastUid) candidate=followed[fIdx++];
    else if(oIdx<others.length && others[oIdx].uid!==lastUid) candidate=others[oIdx++];
    else if(fIdx<followed.length) candidate=followed[fIdx++];
    else if(oIdx<others.length) candidate=others[oIdx++];
    if(candidate){ mixed.push(candidate); lastUid=candidate.uid; }
  }
  // Keep the newest items at the top; among equally dated items, prefer content shown fewer times.
  return sortFreshFeed(mixed,'post');
}

window.toggleHomeReelSound = (reelId,button) => {
  const video=document.querySelector(`video[data-reel-preview="${reelId}"]`);
  if(!video)return;
  const willUnmute=video.muted;
  if(willUnmute){
    window.vbStopAllMedia(video, { keepMutedVideos: true });
  }
  document.querySelectorAll('.home-reel-video').forEach(v=>{
    if(v!==video){
      v.muted=true;
      const b=v.parentElement?.querySelector('button[aria-label="Reel sound"]');
      if(b) b.innerHTML='<i class="fa-solid fa-volume-xmark"></i>';
    }
  });
  video.muted=!willUnmute;
  const _rawRSrc = video.dataset.streamSrc || video.getAttribute('src') || '';
  if(_rawRSrc && window.vbVideoCache && (!video.getAttribute('src') || willUnmute)){
    window.vbVideoCache.attachAndPlay(video, _rawRSrc, { mediaKey: video.dataset.vbMediaKey || ('reel:' + reelId), autoCacheDelayMs: 900 });
  } else {
    video.play().catch(()=>{});
  }
  button.innerHTML=video.muted?'<i class="fa-solid fa-volume-xmark"></i>':'<i class="fa-solid fa-volume-high"></i>';
  if(!video.muted) showToast('Reel sound on');
};

window.renderHomeFeed = renderHomeFeed;
function renderHomeFeed(){
  if(typeof window._vbRenderHomeFeedV4 === 'function') return window._vbRenderHomeFeedV4();
  const notice=document.getElementById("new-content-notice"); if(notice) notice.remove();
  const feed=document.getElementById("home-feed");
  feed.innerHTML='';
  const mixedPosts=getMixedFeed().filter(post=>!isUserBlockedLocally(post.uid)&&!((allUsers.find(x=>x.uid===post.uid)?.blockedUsers||[]).includes(currentUser.uid)));
  let adCounter=0;
  mixedPosts.forEach(post=>{
    const u=allUsers.find(usr=>usr.uid===post.uid)||{name:'User',avatar:'https://picsum.photos/100'};
    const isLiked = post.likes && post.likes.includes(currentUser.uid);
    const isOwnPost = post.uid===currentUser.uid;
    const userStories = groupedStories[post.uid]||[];
    const hasUnviewedStory = userStories.some(s=>!hasViewedStory(s.id));

    let avatarHtml=`<img src="${u.avatar}" style="width:34px;height:34px;border-radius:50%;object-fit:cover;">`;
    if(hasUnviewedStory) avatarHtml=`<div class="feed-story-ring has-story"><img src="${u.avatar}"></div>`;
    let videoMuted = post.musicUrl?'muted':'';
    const isVidPost = isVideoMediaUrl(post.mediaUrl);
    if(isVidPost && window.vbOffline){
      window.vbOffline.registerMedia('post', post.id, {
        mediaUrl: post.mediaUrl,
        caption: post.caption || '',
        creatorName: u.name || 'Creator',
        creatorAvatar: u.avatar || ''
      });
    }
    let mediaHtml = isVidPost
      ? `<video class="post-media" data-stream-src="${post.mediaUrl}" data-vb-media-key="post:${post.id}" preload="none" playsinline webkit-playsinline controls loop ${videoMuted}></video>`
      : `<img class="post-media" src="${post.mediaUrl}" loading="lazy" decoding="async">`;
    let audioHtml = post.musicUrl?`
      <audio id="post-audio-${post.id}" src="${post.musicUrl}" loop preload="auto"></audio>
      <div class="audio-toggle-btn" onclick="togglePostAudio('${post.id}')" id="audio-btn-${post.id}"><i class="fas fa-volume-mute"></i></div>
      <div style="padding:6px 16px;font-size:12px;color:#1a1a2e;background:#f8fafc;border-bottom:1px solid #eef2f7;display:flex;align-items:center;">
        <i class="fas fa-music" style="color:#c59b27;margin-right:8px;animation:spin 3s linear infinite;"></i> 
        <marquee scrollamount="4" style="width:100%;vertical-align:middle;font-weight:500;">${vbEsc(post.musicName)} • Original Audio</marquee>
      </div>
    `:'';
    const div=document.createElement('div');
    div.className='post-card';
    div.setAttribute('data-post-id',post.id);
    div.innerHTML=`
      <div class="post-header">
        <div class="post-user-info" onclick="handleFeedProfileClick('${vbEsc(post.uid)}')">${avatarHtml}<span>${vbEsc(u.name)}</span></div>
        <i class="fa-solid fa-ellipsis post-menu-btn" onclick="openPostMenu('${post.id}','${post.uid}',${isOwnPost})"></i>
      </div>
      <div class="post-media-wrapper" id="post-wrapper-${post.id}">
        ${mediaHtml}
        ${audioHtml}
      </div>
      ${isVidPost ? `
      <div class="vb-video-offline-bar" data-vb-ol-bar="post:${post.id}">
        <div class="vb-ol-bar-info">
          <span class="vb-ol-cache-tag hidden" data-vb-cache-tag="post:${post.id}">⚡ Cached</span>
          <span class="vb-ol-bar-hint">Save to watch without data</span>
        </div>
        <button type="button" class="vb-offline-save-btn" data-vb-ol-btn="post:${post.id}" onclick="event.stopPropagation();window.vbOffline && window.vbOffline.handleButtonClick('post','${post.id}')">
          <i class="fa-solid fa-cloud-arrow-down"></i><span>Offline</span>
        </button>
        <div class="vb-ol-prog"><div class="vb-ol-prog-fill"></div></div>
      </div>` : ''}
      <div class="post-actions" id="action-div-${post.id}">
        <i class="${isLiked?'fa-solid liked':'fa-regular'} fa-heart" onclick="togglePostLike('${post.id}','${post.uid}',${isLiked})" style="${isLiked?'color:#ef4444;':''}"></i>
        <i class="fa-regular fa-comment" onclick="openComments('${post.id}','${post.uid}')"></i>
        <i class="fa-regular fa-paper-plane" onclick="openShareModal('${post.id}')"></i>
      </div>
      <div class="post-likes" style="display:flex;justify-content:space-between;align-items:center;">
        <span id="likes-count-${post.id}" onclick="openPostLikes('${post.id}')">${post.likes?post.likes.length:0} likes</span>
        <span id="views-count-${post.id}" style="color:#8892a6;font-weight:500;"><i class="fa-solid fa-eye"></i> ${post.views||0}</span>
      </div>
      ${post.caption?`<div class="post-caption" style="padding-bottom:6px;"><span style="font-weight:600;">${vbEsc(u.name)}</span> ${vbEsc(post.caption)}</div>`:''}
      <div style="font-size:10px;color:#8892a6;padding:0 16px 16px;font-weight:500;">${formatPostDate(post.timestamp)}</div>
    `;
    feed.appendChild(div);
    const wrap=div.querySelector(`#post-wrapper-${post.id}`);
    if(wrap) attachDoubleTapLike(wrap,post);

    adCounter++;
  });
  // Show reel thumbnails in the home feed like Instagram; include any manually pushed reels from Vibely Algorithm.
  const _algoHomePushedReels = (typeof window.vbGetAlgoPushedIds === 'function') ? window.vbGetAlgoPushedIds('reel', 'home') : [];
  const _homeBaseReels = sortFreshFeed((window.allReelsGlobal||[]).filter(reel=>!isUserBlockedLocally(reel.uid)),'reel');
  const _homeReelList = [
    ..._algoHomePushedReels.map(id => _homeBaseReels.find(r => r.id === id)).filter(Boolean),
    ..._homeBaseReels.filter(r => !_algoHomePushedReels.includes(r.id)).slice(0, 6)
  ];
  _homeReelList.forEach(reel=>{
    const owner=allUsers.find(usr=>usr.uid===reel.uid)||{name:'User',avatar:'https://picsum.photos/100'};
    if(window.vbOffline){
      window.vbOffline.registerMedia('reel', reel.id, {
        mediaUrl: reel.mediaUrl || '',
        caption: reel.caption || '',
        creatorName: owner.name || 'Creator',
        creatorAvatar: owner.avatar || ''
      });
    }
    const card=document.createElement('div');
    card.className='post-card';
    card.dataset.feedContentType='reel'; card.dataset.feedContentId=reel.id;
    const posterAttr = (typeof window.vbGetVideoPoster==='function' && (reel.mediaUrl||'').includes('res.cloudinary.com')) ? `poster="${window.vbGetVideoPoster(reel.mediaUrl)}"` : '';
    card.innerHTML=`
      <div class="post-header">
        <div class="post-user-info" onclick="handleFeedProfileClick('${reel.uid}')">
          <img src="${owner.avatar||'https://picsum.photos/100'}" style="width:34px;height:34px;border-radius:50%;object-fit:cover;">
          <span>${vbEsc(owner.name||'User')} <small style="color:#c59b27;font-weight:500;">· Reel</small></span>
        </div>
        <i class="fa-solid fa-clapperboard" style="color:#c59b27;font-size:18px;"></i>
      </div>
      <div class="post-media-wrapper home-reel-preview" style="position:relative;cursor:pointer;" onclick="navigateTo('reels', '${reel.id}')">
        <video class="post-media home-reel-video" data-reel-preview="${reel.id}" data-stream-src="${reel.mediaUrl||''}" data-vb-media-key="reel:${reel.id}" ${posterAttr} muted playsinline webkit-playsinline loop preload="none" style="width:100%;max-height:420px;object-fit:contain;background:#080808;"></video>
        <button type="button" aria-label="Reel sound" onclick="event.stopPropagation();window.toggleHomeReelSound('${reel.id}',this)" style="position:absolute;right:12px;top:12px;z-index:4;width:40px;height:40px;border-radius:50%;border:1px solid #ffffff88;background:#0009;color:#fff;font-size:16px;"><i class="fa-solid fa-volume-xmark"></i></button>
        <div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#fff;font-size:44px;text-shadow:0 2px 8px #000;pointer-events:none;"><i class="fa-solid fa-circle-play"></i></div>
        <span style="position:absolute;left:12px;top:12px;color:#fff;background:#111b;border-radius:8px;padding:4px 8px;font-size:11px;font-weight:700;"><i class="fa-solid fa-film"></i> REEL</span>
      </div>
      <div class="vb-video-offline-bar" data-vb-ol-bar="reel:${reel.id}">
        <div class="vb-ol-bar-info">
          <span class="vb-ol-cache-tag hidden" data-vb-cache-tag="reel:${reel.id}">⚡ Cached</span>
          <span class="vb-ol-bar-hint">Save to watch without data</span>
        </div>
        <button type="button" class="vb-offline-save-btn" data-vb-ol-btn="reel:${reel.id}" onclick="event.stopPropagation();window.vbOffline && window.vbOffline.handleButtonClick('reel','${reel.id}')">
          <i class="fa-solid fa-cloud-arrow-down"></i><span>Offline</span>
        </button>
        <div class="vb-ol-prog"><div class="vb-ol-prog-fill"></div></div>
      </div>
      ${reel.caption?`<div class="post-caption"><strong>${vbEsc(owner.name||'User')}</strong> ${vbEsc(reel.caption)}</div>`:''}
    `;
    feed.appendChild(card);
  });
  // Mix posts and Reels together instead of grouping by upload type/time.
  // Keep each item's random position stable for this user so realtime updates don't reshuffle the whole feed.
  const mixKey=`golpo_feed_mix_${currentUser?.uid||'guest'}`;
  let mixRanks={};
  try { mixRanks=JSON.parse(localStorage.getItem(mixKey)||'{}'); } catch(e) { mixRanks={}; }
  const contentCards=Array.from(feed.querySelectorAll('.post-card'));
  contentCards.forEach(card=>{
    const type=card.dataset.feedContentType||'post';
    const id=card.dataset.feedContentId||card.dataset.postId||card.getAttribute('data-post-id');
    const key=`${type}:${id}`;
    if(!mixRanks[key]) mixRanks[key]=Math.random();
    card.dataset.mixRank=String(mixRanks[key]);
  });
  try { localStorage.setItem(mixKey,JSON.stringify(mixRanks)); } catch(e) {}
  feed.querySelectorAll('.ad-slot,.vb-infeed-ad-slot').forEach(ad=>ad.remove());
  const _algoHomePriority = (typeof window.vbGetAlgoHomePriorityMap === 'function') ? window.vbGetAlgoHomePriorityMap() : {};
  contentCards.sort((a,b)=>{
    const ka = (a.dataset.feedContentType||'post') + ':' + (a.dataset.feedContentId||a.dataset.postId||a.getAttribute('data-post-id'));
    const kb = (b.dataset.feedContentType||'post') + ':' + (b.dataset.feedContentId||b.dataset.postId||b.getAttribute('data-post-id'));
    const pa = _algoHomePriority[ka] || 0;
    const pb = _algoHomePriority[kb] || 0;
    if(pb !== pa) return pb - pa;
    return Number(a.dataset.mixRank)-Number(b.dataset.mixRank);
  });
  feed.innerHTML='';
  const adInterval = contentCards.length >= 6 ? 4 : 3;
  contentCards.forEach((card,index)=>{
    feed.appendChild(card);
    if((index+1) % adInterval === 0){
      const slot=document.createElement('div');
      slot.className='vb-infeed-ad-slot';
      feed.appendChild(slot);
    }
  });
  if(typeof window.vbFillAllAdSlots === 'function') window.vbFillAllAdSlots();
  if(window.feedObserver) window.feedObserver.disconnect();
  window.feedObserver=new IntersectionObserver((entries)=>{
    const homeActive = document.getElementById('home-page')?.classList.contains('active');
    const blockedByOverlay = window.vbHasBlockingOverlay();
    entries.forEach(entry=>{
      const audios=entry.target.querySelectorAll('audio');
      const videos=entry.target.querySelectorAll('video');
      if(entry.isIntersecting && homeActive && !blockedByOverlay){
        const feedType=entry.target.dataset.feedContentType;
        const feedId=entry.target.dataset.feedContentId;
        if(feedType && feedId) window.markFeedExposure(feedType,feedId);
        let pid=entry.target.getAttribute('data-post-id');
        if(pid) window.markFeedExposure('post',pid);
        if(pid && !window.viewedPostsSession.has(pid)){
          window.viewedPostsSession.add(pid);
          let p=allPosts.find(x=>x.id===pid);
          if(p){
            p.views=(p.views||0)+1;
            let vElem=document.getElementById(`views-count-${pid}`);
            if(vElem) vElem.innerHTML=`<i class="fa-solid fa-eye"></i> ${p.views}`;
            updateDoc(doc(db,"posts",pid),{views:increment(1)}).catch(e=>console.log(e));
          }
        }
        videos.forEach(v=>{
          if(!v.muted) window.vbStopAllMedia(v, { keepMutedVideos: true });
          const rawUrl = v.dataset.streamSrc || v.getAttribute('src') || '';
          const mKey = v.dataset.vbMediaKey || '';
          if(rawUrl && window.vbVideoCache){
            window.vbVideoCache.attachAndPlay(v, rawUrl, { mediaKey: mKey, autoCacheDelayMs: 1200 });
          } else {
            let p=v.play();if(p!==undefined)p.catch(()=>{});
          }
        });
        audios.forEach(a=>{
          window.vbStopAllMedia(a, { keepMutedVideos: true });
          let p=a.play();
          if(p!==undefined){
            p.then(()=>{
              const btnElem=document.getElementById(a.id.replace('post-audio-','audio-btn-'));
              if(btnElem){btnElem.innerHTML='<i class="fas fa-volume-up"></i>';btnElem.classList.add('playing');}
            }).catch(()=>{});
          }
        });
      }else{
        audios.forEach(a=>{
          if(!a.paused){
            a.pause();
            const btnElem=document.getElementById(a.id.replace('post-audio-','audio-btn-'));
            if(btnElem){btnElem.innerHTML='<i class="fas fa-volume-mute"></i>';btnElem.classList.remove('playing');}
          }
        });
        videos.forEach(v=>{
          if(v._vbCacheWarmTimer){ clearTimeout(v._vbCacheWarmTimer); v._vbCacheWarmTimer = null; }
          if(!v.paused) v.pause();
        });
      }
    });
  },{root:document.getElementById('home-page'),threshold:0.6});
  feed.querySelectorAll('.post-card').forEach(card=>window.feedObserver.observe(card));
  if(window.vbOffline) window.vbOffline.refreshAllButtons();
}

window.handleFeedProfileClick = (uid) => {
  const userStories=groupedStories[uid]||[];
  const hasUnviewed=userStories.some(s=>!hasViewedStory(s.id));
  if(hasUnviewed) startStoryViewer(uid,false);
  else viewProfile(uid);
};

window.togglePostAudio = (postId) => {
  const audioElem=document.getElementById(`post-audio-${postId}`);
  const btnElem=document.getElementById(`audio-btn-${postId}`);
  if(!audioElem||!btnElem) return;
  if(audioElem.paused){
    window.vbStopAllMedia(audioElem, { keepMutedVideos: true });
    let p=audioElem.play();
    if(p!==undefined)p.catch(()=>{});
    btnElem.innerHTML='<i class="fas fa-volume-up"></i>';
    btnElem.classList.add('playing');
  }else{
    audioElem.pause();
    btnElem.innerHTML='<i class="fas fa-volume-mute"></i>';
    btnElem.classList.remove('playing');
  }
};

// ==========================================
// POST MENU (Report / Delete)
// ==========================================
window.openPostMenu = (postId, ownerUid, isOwn) => {
  reportTargetType='post';
  reportTargetId=postId;
  reportTargetOwner=ownerUid;
  const reportBtn = document.getElementById('post-menu-report');
  const deleteBtn = document.getElementById('post-menu-delete');
  reportBtn.onclick = () => { closeModals(); openReportModal('post', postId, ownerUid); };
  if(isOwn){
    reportBtn.style.display='none';
    deleteBtn.style.display='flex';
    deleteBtn.onclick = () => { closeModals(); askDeletePost(postId); };
  } else {
    reportBtn.style.display='flex';
    deleteBtn.style.display='none';
  }
  document.getElementById('post-menu-modal').classList.remove('hidden');
};

// ==========================================
// REPORT SYSTEM
// ==========================================
const REPORT_REASONS = [
  {id:'nudity', icon:'fa-eye-slash', label:'Nudity or sexual content'},
  {id:'violence', icon:'fa-hand-fist', label:'Violence or dangerous content'},
  {id:'harassment', icon:'fa-user-slash', label:'Harassment or bullying'},
  {id:'hate', icon:'fa-ban', label:'Hate speech'},
  {id:'selfharm', icon:'fa-heart-crack', label:'Suicide or self-harm'},
  {id:'spam', icon:'fa-triangle-exclamation', label:'Spam or scam'},
  {id:'child', icon:'fa-child', label:'Child abuse (CSAE)'},
  {id:'copyright', icon:'fa-copyright', label:'Copyright violation'},
  {id:'other', icon:'fa-ellipsis', label:'Other'}
];

window.openReportModal = (type, targetId, ownerUid) => {
  reportTargetType = type;
  reportTargetId = targetId;
  reportTargetOwner = ownerUid;
  selectedReportReason = null;
  if(typeof window.vbPauseStoryViewer === 'function' && !document.getElementById('story-viewer')?.classList.contains('hidden')){
    window.vbPauseStoryViewer();
  }
  const c = document.getElementById('report-reasons');
  c.innerHTML = '';
  REPORT_REASONS.forEach(r=>{
    const b = document.createElement('button');
    b.className = 'report-reason-btn';
    b.innerHTML = `<i class="fa-solid ${r.icon}" style="width:22px;color:#ef4444;"></i> ${r.label}`;
    b.onclick = () => {
      document.querySelectorAll('.report-reason-btn').forEach(x=>x.classList.remove('selected'));
      b.classList.add('selected');
      selectedReportReason = r.id;
      document.getElementById('report-submit-btn').disabled = false;
    };
    c.appendChild(b);
  });
  document.getElementById('report-submit-btn').disabled = true;
  const modal = document.getElementById('report-modal');
  modal.classList.remove('hidden');
  window.vbSyncNativeLayerLock();
};

window.closeReportModal = () => {
  document.getElementById('report-modal').classList.add('hidden');
  window.vbSyncNativeLayerLock();
  if(typeof window.vbResumeStoryViewer === 'function' && !document.getElementById('story-viewer')?.classList.contains('hidden')){
    window.vbResumeStoryViewer();
  }
};

window.submitReport = async () => {
  if(!selectedReportReason) return;
  const btn = document.getElementById('report-submit-btn');
  btn.disabled = true; btn.innerText = 'Submitting...';
  try{
    await addDoc(collection(db,'reports'),{
      contentType: reportTargetType,
      contentId: reportTargetId,
      reportedUserUid: reportTargetOwner,
      reporterUid: currentUser.uid,
      reason: selectedReportReason,
      status: 'pending',
      timestamp: Date.now(),
      createdAt: serverTimestamp()
    });
    showToast('✅ Report submitted. Our team will review it.');
    window.closeReportModal();
  }catch(e){
    console.error(e);
    showToast('Failed to submit report. Try again.');
  }
  btn.disabled = false; btn.innerText = 'Submit Report';
};

window.reportStory = () => {
  if(isMySt) return showToast("You can't report your own story");
  if(actStArr && actStArr[actStoryIdx]){
    openReportModal('story', actStArr[actStoryIdx].id, actStoryU);
  }
};

window.reportUserFromChat = () => {
  if(actChatU) openReportModal('user', actChatU, actChatU);
};

// ==========================================
// EXPLORE & SEARCH
// ==========================================
window.searchUsers = () => {
  const q=document.getElementById("exploreSearch").value.trim().toLowerCase();
  if(q.length>0){
    document.getElementById("explore-default").classList.add("hidden");
    document.getElementById("explore-grid").classList.remove("hidden");
    renderExploreGrid(q);
  }else{
    document.getElementById("explore-default").classList.remove("hidden");
    document.getElementById("explore-grid").classList.add("hidden");
  }
};

function renderExploreGrid(q){
  const grid=document.getElementById("explore-grid");
  grid.innerHTML='';
  const recentChatIds=JSON.parse(localStorage.getItem('golpo_recent_chats_'+(currentUser?.uid||''))||'[]');
  const myProfile=allUsers.find(u=>(u.uid||u.id)===currentUser?.uid)||{};
  const following=Array.isArray(myProfile.following)?myProfile.following:[];
  let f=allUsers.filter(u=>{const uid=u.uid||u.id;return uid&&uid!==currentUser?.uid&&!isUserBlockedLocally(uid)&&!(u.blockedUsers||[]).includes(currentUser?.uid);});
  // Default view prioritizes people followed and recent chats. Typing a search searches all Firebase-loaded users.
  if(q) f=f.filter(u=>(u.name||'').toLowerCase().includes(q)||(u.username||'').toLowerCase().includes(q)||(u.email||'').toLowerCase().includes(q));
  else f.sort((a,b)=>{const au=a.uid||a.id,bu=b.uid||b.id;const ar=recentChatIds.includes(au)?2:(following.includes(au)?1:0);const br=recentChatIds.includes(bu)?2:(following.includes(bu)?1:0);return br-ar||(a.name||'').localeCompare(b.name||'');});
  f.forEach(user=>{
    const div=document.createElement('div');
    div.className='grid-item';
    div.onclick=()=>viewProfile(user.uid);
    div.innerHTML=`<img src="${user.avatar||'https://picsum.photos/200'}" loading="lazy" decoding="async">`;
    grid.appendChild(div);
  });
}

// ==========================================
// STORY BAR
// ==========================================
function hasViewedStory(storyId){ return viewedStories[storyId]===true; }

function renderStoryBar(){
  const cont=document.getElementById("story-container");
  cont.innerHTML='';
  const m=document.createElement('div');
  m.className='story-item';
  if(myActiveStories.length>0){
    const t=myActiveStories[myActiveStories.length-1].mediaUrl.replace(/\.(mp4|webm|mov)$/i,'.jpg');
    m.innerHTML=`<div class="story-ring" style="border:2px solid #eef2f7;background:transparent;"><img src="${t}"></div><span class="story-name">Your Story</span>`;
    m.onclick=()=>startStoryViewer(currentUser.uid,true);
  }else{
    m.innerHTML=`<div class="story-ring add-story"><i class="fa-solid fa-plus" style="font-size:24px;color:#8892a6;"></i></div><span class="story-name">Your Story</span>`;
    m.onclick=()=>openUploadMenu();
  }
  cont.appendChild(m);
  const sortedUsers=Object.keys(groupedStories).sort((a,b)=>{
    const aViewed=groupedStories[a].every(s=>hasViewedStory(s.id));
    const bViewed=groupedStories[b].every(s=>hasViewedStory(s.id));
    if(aViewed && !bViewed) return 1;
    if(!aViewed && bViewed) return -1;
    return 0;
  });
  sortedUsers.forEach(uid=>{
    const u=allUsers.find(usr=>usr.uid===uid)||{name:'User',avatar:'https://picsum.photos/100'};
    const cfList=Array.isArray(u.closeFriends)?u.closeFriends:[];
    const visibleStories=(groupedStories[uid]||[]).filter(s=>!s.closeFriendsOnly || cfList.includes(currentUser?.uid));
    if(!visibleStories.length) return;
    const hasUnviewed=visibleStories.some(s=>!hasViewedStory(s.id));
    const hasCloseFriendStory=visibleStories.some(s=>s.closeFriendsOnly && !hasViewedStory(s.id));
    const t=visibleStories[visibleStories.length-1].mediaUrl.replace(/\.(mp4|webm|mov)$/i,'.jpg');
    const div=document.createElement('div');
    div.className='story-item';
    let ringClass='story-ring';
    if(hasCloseFriendStory) ringClass+=' close-friends';
    else if(hasUnviewed) ringClass+=' has-story';
    else ringClass+=' viewed';
    div.innerHTML=`<div class="${ringClass}"><img src="${vbSafeUrl(t,'https://picsum.photos/100')}"></div><span class="story-name">${vbEsc(u.name)}</span>`;
    div.onclick=()=>{ startStoryViewer(uid,false); };
    cont.appendChild(div);
  });
}

// ==========================================
// POST VIEWER
// ==========================================
window.openPostViewer = (postId) => {
  window.vbStopAllMedia(null);
  const post=allPosts.find(p=>p.id===postId);
  if(!post) return showToast("Post unavailable");
  const userObj=allUsers.find(u=>u.uid===post.uid)||{name:'User',avatar:'https://picsum.photos/100'};
  const isLiked=post.likes && post.likes.includes(currentUser.uid);
  const likeCount=post.likes?post.likes.length:0;
  const isOwnPost = post.uid===currentUser.uid;

  document.getElementById('pv-user-info').innerHTML=`<img src="${vbSafeUrl(userObj.avatar,'https://picsum.photos/100')}" style="width:34px;height:34px;border-radius:50%;object-fit:cover;"><span>${vbEsc(userObj.name)}</span>`;

  const mediaContainer=document.getElementById('pv-media');
  let videoMuted=post.musicUrl?'muted':'';
  let mediaHtml=isVideoMediaUrl(post.mediaUrl)
    ? `<video src="${post.mediaUrl}" controls ${videoMuted} style="max-width:100%;max-height:50vh;"></video>`
    : `<img src="${post.mediaUrl}" style="max-width:100%;max-height:50vh;object-fit:contain;">`;
  if(post.musicUrl){
    mediaHtml+=`
      <audio id="pv-audio" src="${post.musicUrl}" loop></audio>
      <div class="audio-toggle-btn playing" onclick="togglePvAudio()" id="pv-audio-btn" style="bottom:40px;"><i class="fas fa-volume-up"></i></div>
      <div style="position:absolute;bottom:0;left:0;width:100%;padding:6px 16px;font-size:12px;color:#fff;background:rgba(0,0,0,.5);display:flex;align-items:center;">
        <i class="fas fa-music" style="margin-right:8px;animation:spin 3s linear infinite;"></i> 
        <marquee scrollamount="4" style="width:100%;vertical-align:middle;font-weight:500;">${vbEsc(post.musicName||'Original Audio')}</marquee>
      </div>`;
  }
  mediaContainer.innerHTML=mediaHtml;
  if(post.musicUrl){
    setTimeout(()=>{
      const pvAudio=document.getElementById('pv-audio');
      if(pvAudio){
        let pp=pvAudio.play();
        if(pp!==undefined){
          pp.catch(()=>{
            const btn=document.getElementById('pv-audio-btn');
            if(btn){btn.innerHTML='<i class="fas fa-volume-mute"></i>';btn.classList.remove('playing');}
          });
        }
      }
    },100);
  }
  document.getElementById('pv-actions').innerHTML=`<i id="pv-heart-icon" class="${isLiked?'fa-solid liked':'fa-regular'} fa-heart" style="${isLiked?'color:#ef4444;':''}cursor:pointer;" onclick="toggleModalLike('${post.id}','${post.uid}')"></i><i class="fa-regular fa-comment" style="cursor:pointer;margin-left:16px;" onclick="openComments('${post.id}','${post.uid}')"></i><i class="fa-regular fa-paper-plane" style="cursor:pointer;margin-left:16px;" onclick="openShareModal('${post.id}')"></i>`;

  // menu button
  const pvMenu=document.getElementById('pv-menu-btn');
  pvMenu.onclick=()=>openPostMenu(post.id, post.uid, isOwnPost);

  document.getElementById('pv-caption').innerHTML=`
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
      <div class="post-likes" id="pv-likes" style="padding:0;">${likeCount} likes</div>
      <div style="color:#8892a6;font-weight:500;font-size:13px;"><i class="fa-solid fa-eye"></i> ${post.views||0} views</div>
    </div>
    ${post.caption?`<div><span style="font-weight:600;">${vbEsc(userObj.name)}</span> ${vbEsc(post.caption)}</div>`:''}
    <div style="font-size:10px;color:#8892a6;margin-top:6px;font-weight:500;">${formatPostDate(post.timestamp)}</div>`;
  document.getElementById('post-viewer-modal').classList.remove('hidden');
};

window.togglePvAudio = () => {
  const aud=document.getElementById('pv-audio');
  const btn=document.getElementById('pv-audio-btn');
  if(!aud||!btn) return;
  if(aud.paused){
    window.vbStopAllMedia(aud, { keepMutedVideos: true });
    aud.play().catch(()=>{});
    btn.innerHTML='<i class="fas fa-volume-up"></i>';
    btn.classList.add('playing');
  }else{
    aud.pause();
    btn.innerHTML='<i class="fas fa-volume-mute"></i>';
    btn.classList.remove('playing');
  }
};

window.toggleModalLike = async (postId,postOwnerUid) => {
  const post=allPosts.find(p=>p.id===postId);
  const isCurrentlyLiked=post && post.likes && post.likes.includes(currentUser.uid);
  const heart=document.getElementById('pv-heart-icon');
  const likesText=document.getElementById('pv-likes');
  let count=post && post.likes?post.likes.length:0;
  if(isCurrentlyLiked){
    heart.className='fa-regular fa-heart';
    heart.style.color='';
    count=Math.max(0,count-1);
  }else{
    heart.className='fa-solid fa-heart liked';
    heart.style.color='#ef4444';
    count+=1;
    heart.style.transform='scale(1.2)';
    setTimeout(()=>heart.style.transform='scale(1)',150);
  }
  likesText.innerText=`${count} likes`;
  await window.togglePostLike(postId,postOwnerUid,isCurrentlyLiked);
};

// ==========================================
// PROFILE
// ==========================================
window.viewProfile = (uid) => {
  const finalUid = uid || (auth.currentUser ? auth.currentUser.uid : null);
  if(finalUid&&currentUser&&finalUid!==currentUser.uid&&((getMyBlockedUids().includes(finalUid))||((allUsers.find(x=>x.uid===finalUid)?.blockedUsers||[]).includes(currentUser.uid)))){showToast('This profile is unavailable due to block settings.');return;}
  window.globalProfileUid = finalUid;
  currentProfileViewUid = finalUid;
  window.currentProfileViewUid = finalUid;
  navigateTo('profile');
};

async function loadProfile(){
  if(!currentUser) return;
  const uid=currentProfileViewUid||currentUser.uid;
  let u=allUsers.find(usr=>(usr.uid||usr.id)===uid || usr.id===uid);
  if(!u){
    if(uid===currentUser.uid) u={uid:currentUser.uid,id:currentUser.uid,name:"My Profile",bio:"Available",avatar:"https://picsum.photos/200",followers:[],following:[]};
    else {
      u = await window.vbEnsureUserLoaded(uid);
      if(!u || !u.uid) return;
    }
  }
  document.getElementById("profile-top-name").innerText=u.name||"Profile";
  document.getElementById("profile-name").innerText=(u.name||"User");
  document.getElementById("profile-bio-text").innerText=u.bio||"";
  document.getElementById("profile-page-avatar").src=u.avatar||"https://picsum.photos/200";
  document.getElementById("stat-followers").innerText=(u.followers||[]).length;
  document.getElementById("stat-following").innerText=(u.following||[]).length;
  const ac=document.getElementById("profile-action-container");
  const ab=document.getElementById("edit-avatar-btn");
  const menuIcon=document.getElementById("profile-menu-icon");
  if(uid===currentUser.uid){
    ac.innerHTML=`<button class="action-btn" onclick="window.openEditProfile()">Edit Profile</button>
    <button id="adminPanelBtn" class="action-btn" style="background:#ef4444;color:#fff;display:${vbIsAdmin()?'block':'none'};" onclick="navigateTo('admin-panel')">
    <i class="fa-solid fa-shield-halved"></i> Admin Panel</button>`;
    ab.style.display='flex';
    menuIcon.style.display='block';
  }else{
    const _meObj = allUsers.find(me=>(me.uid||me.id)===currentUser.uid) || {};
    const isFol = (u.followers||[]).includes(currentUser.uid) || (_meObj.following||[]).includes(uid);
    const followsMe = (_meObj.followers||[]).includes(uid) || (u.following||[]).includes(currentUser.uid);
    const fLabel = isFol ? 'Following' : (followsMe ? 'Follow Back' : 'Follow');
    const fCls = isFol ? 'action-btn' : (followsMe ? 'action-btn primary vb-follow-back-btn' : 'action-btn primary');
    ac.innerHTML=`<button class="${fCls}" id="profile-follow-btn" onclick="toggleFollow('${uid}',${isFol})">${fLabel}</button>
    <button class="action-btn" onclick="openChat('${uid}')">Message</button>
    <button class="action-btn" id="profile-block-btn" style="flex:0 0 44px;background:#fff1f2;border-color:#fecdd3;color:#e11d48;" aria-label="Block user" title="Block user" onclick="window.toggleBlockUser('${uid}')"><i class="fa-solid fa-ban"></i></button>
    <button class="action-btn" style="flex:0 0 44px;background:#fef2f2;border-color:#fee2e2;color:#ef4444;" onclick="openReportModal('user','${uid}','${uid}')"><i class="fa-solid fa-flag"></i></button>`;
    ab.style.display='none';
    menuIcon.style.display='none';
    const blockBtn=document.getElementById('profile-block-btn');
    if(blockBtn){const blocked=isUserBlockedLocally(uid);blockBtn.title=blocked?'Unblock user':'Block user';blockBtn.setAttribute('aria-label',blockBtn.title);blockBtn.innerHTML=blocked?'<i class="fa-solid fa-user-check"></i>':'<i class="fa-solid fa-ban"></i>';blockBtn.style.background=blocked?'#f0fdf4':'#fff1f2';blockBtn.style.color=blocked?'#15803d':'#e11d48';}
  }
  const grid=document.getElementById("profile-posts");
  grid.innerHTML='<div class="spinner" style="margin:20px auto;"></div>';
  const q=query(collection(db,"posts"),where("uid","==",uid));
  getDocs(q).then((snap)=>{
    grid.innerHTML='';
    let userPosts=[];
    snap.forEach(docSnap=>{ userPosts.push({id:docSnap.id,...docSnap.data()}); });
    const pinnedList=Array.isArray(u.pinnedPosts)?u.pinnedPosts:[];
    userPosts.sort((a,b)=>{
      const pa=pinnedList.includes(a.id)?1:0;
      const pb=pinnedList.includes(b.id)?1:0;
      if(pb!==pa) return pb-pa;
      const timeA=a.timestamp?.toMillis?a.timestamp.toMillis():(a.timestamp||0);
      const timeB=b.timestamp?.toMillis?b.timestamp.toMillis():(b.timestamp||0);
      return timeB-timeA;
    });
    if(typeof window.vbRenderProfileHighlights === 'function') window.vbRenderProfileHighlights(uid);
    document.getElementById("stat-posts").innerText=userPosts.length;
    if(userPosts.length===0){
      grid.innerHTML='<p style="text-align:center;width:100%;padding:20px;color:#8892a6;">No posts yet.</p>';
      return;
    }
    userPosts.forEach(p=>{
      if(!allPosts.find(x=>x.id===p.id)) allPosts.push(p);
      const isPin=pinnedList.includes(p.id);
      const div=document.createElement('div');
      div.className='grid-item';
      div.onclick=()=>openPostViewer(p.id);
      div.innerHTML=(isVideoMediaUrl(p.mediaUrl)?`<video class="vb-thumb-video" src="${p.mediaUrl}#t=0.1" muted playsinline webkit-playsinline preload="metadata" onloadeddata="try{if(this.currentTime===0)this.currentTime=0.1;}catch(e){}"></video>`:`<img src="${p.mediaUrl}" loading="lazy">`)+(isPin?'<span class="vb-pin-badge"><i class="fa-solid fa-thumbtack"></i></span>':'');
      grid.appendChild(div);
    });
  }).catch(()=>{
    grid.innerHTML='<p style="text-align:center;width:100%;padding:20px;color:#8892a6;">No posts found.</p>';
  });
}

// ==========================================
// USER BLOCK / UNBLOCK
// Stored on the signed-in user's Firestore document.
// ==========================================
function getMyBlockedUids(){
  const me=allUsers.find(u=>u.uid===currentUser?.uid);
  const ids=Array.isArray(me?.blockedUsers)?me.blockedUsers:currentUser?.blockedUsers;
  return Array.isArray(ids)?ids:[];
}
function isUserBlockedLocally(uid){ return getMyBlockedUids().includes(uid); }
async function isBlockedEitherWay(uid){
  if(!currentUser||!uid) return false;
  try{
    const target=allUsers.find(u=>u.uid===uid);
    if(getMyBlockedUids().includes(uid)) return true;
    if(Array.isArray(target?.blockedUsers)&&target.blockedUsers.includes(currentUser.uid)) return true;
    if(!target){const snap=await getDoc(doc(db,"users",uid));return Array.isArray(snap.data()?.blockedUsers)&&snap.data().blockedUsers.includes(currentUser.uid);}
    return false;
  }catch(e){return false;}
}
window.toggleBlockUser=async(uid)=>{
  if(!currentUser||!uid||uid===currentUser.uid) return;
  const blocked=isUserBlockedLocally(uid);
  const u=allUsers.find(x=>x.uid===uid);
  const name=u?.name||'this user';
  window.openProConfirm(blocked?`Unblock ${name}?`:`Block ${name}?`,async()=>{
    try{
      await updateDoc(doc(db,"users",currentUser.uid),blocked?{blockedUsers:arrayRemove(uid)}:{blockedUsers:arrayUnion(uid)});
      const me=allUsers.find(x=>x.uid===currentUser.uid);
      if(me){me.blockedUsers=me.blockedUsers||[];me.blockedUsers=blocked?me.blockedUsers.filter(x=>x!==uid):Array.from(new Set([...me.blockedUsers,uid]));}
      showToast(blocked?`${name} unblocked`:`${name} blocked`);
      if(!blocked&&actChatU===uid){if(chatUnsub){chatUnsub();chatUnsub=null;}navigateTo('messages');}
      if(currentProfileViewUid===uid&&!blocked){}
      if(document.getElementById('messages-page').classList.contains('active')) renderMessagesList();
      if(document.getElementById('home-page').classList.contains('active')) renderHomeFeed();
      if(document.getElementById('profile-page').classList.contains('active')) loadProfile();
      if(!document.getElementById('blocked-users-modal').classList.contains('hidden')) renderBlockedUsers();
    }catch(e){console.error(e);showToast('Could not update block status. Check Firestore rules.');}
  });
};
function renderBlockedUsers(){
 const l=document.getElementById('blocked-users-list');if(!l)return;l.innerHTML='';
 const ids=getMyBlockedUids();
 if(!ids.length){l.innerHTML='<p style="padding:18px;text-align:center;color:#8892a6;font-size:13px;">You have not blocked anyone.</p>';return;}
 ids.forEach(uid=>{const u=allUsers.find(x=>x.uid===uid)||{name:'User',avatar:'https://picsum.photos/100'};const row=document.createElement('div');row.className='list-item';row.innerHTML=`<img src="${u.avatar||'https://picsum.photos/100'}" alt=""><div class="list-item-content"><strong></strong><span>Blocked</span></div><button class="send-btn">Unblock</button>`;row.querySelector('strong').textContent=u.name||'User';row.querySelector('button').onclick=(e)=>{e.stopPropagation();window.toggleBlockUser(uid);};l.appendChild(row);});
}
window.openBlockedUsers=()=>{document.getElementById('profile-menu-modal').classList.add('hidden');renderBlockedUsers();document.getElementById('blocked-users-modal').classList.remove('hidden');};

// ==========================================
// PROFILE MENU
// ==========================================
window.openProfileMenu = () => document.getElementById('profile-menu-modal').classList.remove('hidden');
window.openAboutApp = () => { document.getElementById('profile-menu-modal').classList.add('hidden'); document.getElementById('about-app-modal').classList.remove('hidden'); };
window.openPrivacyPolicy = () => { document.getElementById('profile-menu-modal').classList.add('hidden'); document.getElementById('privacy-policy-modal').classList.remove('hidden'); };
window.openPublicPrivacyPolicy = () => {
  if (!PUBLIC_PRIVACY_POLICY_URL || PUBLIC_PRIVACY_POLICY_URL.includes('YOUR-DOMAIN')) {
    showToast('Public Privacy Policy URL must be configured before launch.');
    return;
  }
  window.open(PUBLIC_PRIVACY_POLICY_URL, '_blank', 'noopener,noreferrer');
};
window.openTermsOfService = () => { document.getElementById('profile-menu-modal').classList.add('hidden'); document.getElementById('terms-modal').classList.remove('hidden'); };
window.openCommunityGuidelines = () => { document.getElementById('profile-menu-modal').classList.add('hidden'); document.getElementById('community-modal').classList.remove('hidden'); };
window.openChildSafety = () => { document.getElementById('profile-menu-modal').classList.add('hidden'); document.getElementById('child-safety-modal').classList.remove('hidden'); };
window.openContactUs = () => { document.getElementById('profile-menu-modal').classList.add('hidden'); document.getElementById('contact-modal').classList.remove('hidden'); };
window.openDeleteAccount = () => { document.getElementById('profile-menu-modal').classList.add('hidden'); document.getElementById('delete-account-modal').classList.remove('hidden'); };

// ==========================================
// DELETE ACCOUNT (FULL DATA WIPE)
// ==========================================
window.confirmDeleteAccount = async () => {
  const input = document.getElementById('delete-confirm-input');
  if(input.value.trim().toUpperCase() !== 'DELETE'){
    return showToast('Please type DELETE to confirm');
  }
  const loader = document.getElementById('global-loader');
  const loaderTxt = document.getElementById('loader-text');
  loader.classList.remove('hidden');
  loaderTxt.innerText = "Deleting your account and all data...";

  try{
    if(!auth.currentUser || !currentUser){
      throw new Error('You must be signed in to delete your account.');
    }
    const uid = auth.currentUser.uid;

    // 1. Posts
    const postsSnap = await getDocs(query(collection(db,"posts"), where("uid","==",uid)));
    for(const d of postsSnap.docs){ await deleteDoc(doc(db,"posts",d.id)); }

    // 2. Stories
    const storiesSnap = await getDocs(query(collection(db,"stories"), where("uid","==",uid)));
    for(const d of storiesSnap.docs){ await deleteDoc(doc(db,"stories",d.id)); }

    // 3. Reels
    const reelsSnap = await getDocs(query(collection(db,"reels"), where("uid","==",uid)));
    for(const d of reelsSnap.docs){ await deleteDoc(doc(db,"reels",d.id)); }

    // 4. Notifications (sent & received)
    const n1 = await getDocs(query(collection(db,"notifications"), where("fromUid","==",uid)));
    for(const d of n1.docs){ await deleteDoc(doc(db,"notifications",d.id)); }
    const n2 = await getDocs(query(collection(db,"notifications"), where("toUid","==",uid)));
    for(const d of n2.docs){ await deleteDoc(doc(db,"notifications",d.id)); }

    // 5. Reports by this user
    const r1 = await getDocs(query(collection(db,"reports"), where("reporterUid","==",uid)));
    for(const d of r1.docs){ await deleteDoc(doc(db,"reports",d.id)); }

    // 6. Deleted-user marker (kept for moderation history)
    await setDoc(doc(db,"deletedUsers",uid),{
      uid, deletedAt: serverTimestamp(), selfDeleted: true
    });

    // 7. User doc
    await deleteDoc(doc(db,"users",uid));

    // Delete Firebase Authentication account too. Firebase may require recent sign-in.
    await deleteUser(auth.currentUser);
    document.getElementById('delete-account-modal').classList.add('hidden');
    input.value = '';
    loader.classList.add('hidden');
    showToast('Account deleted.');
  }catch(e){
    console.error('Account deletion error:', e);
    loader.classList.add('hidden');
    const msg = e?.code === 'auth/requires-recent-login'
      ? 'For security, log out, log in again, then retry account deletion.'
      : 'Deletion did not fully complete. Contact sudipta@gmail.com for assistance.';
    showToast(msg);
  }
};

// ==========================================
// FOLLOW & LIKE
// ==========================================
const _vbFollowLocks = new Set();
window.vbRefreshProfileFollowBtn = () => {
  if(!currentUser || !currentProfileViewUid || currentProfileViewUid === currentUser.uid) return;
  const btn = document.getElementById('profile-follow-btn');
  if(!btn) return;
  const me = allUsers.find(u => (u.uid || u.id) === currentUser.uid) || {};
  const target = allUsers.find(u => (u.uid || u.id) === currentProfileViewUid) || {};
  const isFol = (Array.isArray(me.following) && me.following.includes(currentProfileViewUid)) ||
    (Array.isArray(target.followers) && target.followers.includes(currentUser.uid));
  const followsMe = (Array.isArray(me.followers) && me.followers.includes(currentProfileViewUid)) ||
    (Array.isArray(target.following) && target.following.includes(currentUser.uid));
  btn.innerText = isFol ? 'Following' : (followsMe ? 'Follow Back' : 'Follow');
  btn.classList.toggle('primary', !isFol);
  btn.classList.toggle('vb-follow-back-btn', !isFol && followsMe);
  btn.setAttribute('onclick', `toggleFollow('${currentProfileViewUid}',${isFol})`);
};

window.toggleFollow = async (targetUid, isFollowing) => {
  if(!currentUser || !targetUid || targetUid === currentUser.uid) return;
  if(_vbFollowLocks.has(targetUid)) return;
  _vbFollowLocks.add(targetUid);
  const btn = document.getElementById('profile-follow-btn');
  if(btn && currentProfileViewUid === targetUid) btn.disabled = true;
  try{
    const targetUser = await window.vbEnsureUserLoaded(targetUid);
    const myUser = allUsers.find(u => (u.uid || u.id) === currentUser.uid);
    const targetDocId = (targetUser && (targetUser.id || targetUser.uid)) || targetUid;
    const myDocId = (myUser && myUser.id) || currentUser.uid;
    const targetRef = doc(db, 'users', targetDocId);
    const myRef = doc(db, 'users', myDocId);

    // Fetch latest Firestore state so stale buttons never reverse Follow/Unfollow
    const [targetSnap, mySnap] = await Promise.all([getDoc(targetRef), getDoc(myRef)]);
    if(!targetSnap.exists() || !mySnap.exists()) throw new Error('User document missing');
    const targetData = targetSnap.data() || {};
    const myData = mySnap.data() || {};
    const currentlyFollowing = (Array.isArray(targetData.followers) && targetData.followers.includes(currentUser.uid)) ||
      (Array.isArray(myData.following) && myData.following.includes(targetUid));
    const followsMe = (Array.isArray(myData.followers) && myData.followers.includes(targetUid)) ||
      (Array.isArray(targetData.following) && targetData.following.includes(currentUser.uid));

    if(currentlyFollowing){
      await Promise.all([
        updateDoc(targetRef, { followers: arrayRemove(currentUser.uid) }),
        updateDoc(myRef, { following: arrayRemove(targetUid) })
      ]);
    }else{
      await Promise.all([
        updateDoc(targetRef, { followers: arrayUnion(currentUser.uid) }),
        updateDoc(myRef, { following: arrayUnion(targetUid) })
      ]);
      try{ await sendNotification(targetUid, 'follow'); }catch(notificationError){ console.warn('Follow saved, notification error:', notificationError); }
    }

    const updatedIsFollowing = !currentlyFollowing;
    let localTarget = allUsers.find(u => (u.uid || u.id) === targetDocId);
    if(!localTarget){ localTarget = { id: targetDocId, uid: targetDocId, ...targetData }; allUsers.push(localTarget); window.allUsers = allUsers; }
    let localMe = allUsers.find(u => (u.uid || u.id) === myDocId);
    if(!localMe){ localMe = { id: myDocId, uid: myDocId, ...myData }; allUsers.push(localMe); window.allUsers = allUsers; }

    localTarget.followers = Array.isArray(targetData.followers) ? [...targetData.followers] : [];
    localTarget.followers = updatedIsFollowing
      ? [...new Set([...localTarget.followers, currentUser.uid])]
      : localTarget.followers.filter(x => x !== currentUser.uid);

    localMe.following = Array.isArray(myData.following) ? [...myData.following] : [];
    localMe.following = updatedIsFollowing
      ? [...new Set([...localMe.following, targetUid])]
      : localMe.following.filter(x => x !== targetUid);

    if(btn && currentProfileViewUid === targetUid){
      btn.innerText = updatedIsFollowing ? 'Following' : (followsMe ? 'Follow Back' : 'Follow');
      btn.classList.toggle('primary', !updatedIsFollowing);
      btn.classList.toggle('vb-follow-back-btn', !updatedIsFollowing && followsMe);
      btn.setAttribute('onclick', `toggleFollow('${targetUid}',${updatedIsFollowing})`);
    }
    const stat = document.getElementById('stat-followers');
    if(stat && currentProfileViewUid === targetUid) stat.innerText = localTarget.followers.length;
    const followingStat = document.getElementById('stat-following');
    if(followingStat && currentProfileViewUid === currentUser.uid) followingStat.innerText = localMe.following.length;

    // Sync any Follow / Follow Back buttons visible in notifications & followers modal
    document.querySelectorAll(`[data-vb-follow-uid="${targetUid}"]`).forEach(el => {
      el.textContent = updatedIsFollowing ? 'Following' : (followsMe ? 'Follow Back' : 'Follow');
      el.classList.toggle('following', updatedIsFollowing);
      el.classList.toggle('follow-back', !updatedIsFollowing && followsMe);
    });
    if(typeof window.vbRenderNotifications === 'function' && document.getElementById('notifications-page')?.classList.contains('active')){
      window.vbRenderNotifications();
    }
  }catch(err){
    console.error('Follow update failed:', err);
    showToast(err?.code === 'permission-denied' ? 'Follow blocked by Firestore rules.' : 'Follow failed. Check internet and retry.');
  }finally{
    _vbFollowLocks.delete(targetUid);
    if(btn && currentProfileViewUid === targetUid) btn.disabled = false;
  }
};

const _vbPostLikeLocks = new Set();
window.togglePostLike = async (postId, postOwnerUid, isCurrentlyLikedArg) => {
  if(!currentUser || !postId) return;
  if(_vbPostLikeLocks.has(postId)) return;
  const post = allPosts.find(p => p.id === postId);
  const wasLiked = post
    ? (Array.isArray(post.likes) && post.likes.includes(currentUser.uid))
    : !!isCurrentlyLikedArg;
  const nowLiked = !wasLiked;

  const paintPostHeart = (liked) => {
    const actionDiv = document.getElementById(`action-div-${postId}`);
    if(actionDiv){
      const heartIcon = actionDiv.querySelector('.fa-heart');
      if(heartIcon){
        heartIcon.className = liked ? 'fa-solid fa-heart liked' : 'fa-regular fa-heart';
        heartIcon.style.color = liked ? '#ef4444' : '';
        heartIcon.setAttribute('onclick', `togglePostLike('${postId}','${postOwnerUid}',${liked})`);
      }
    }
    const pvHeart = document.getElementById('pv-heart-icon');
    if(pvHeart && pvHeart.getAttribute('onclick')?.includes(`'${postId}'`)){
      pvHeart.className = liked ? 'fa-solid fa-heart liked' : 'fa-regular fa-heart';
      pvHeart.style.color = liked ? '#ef4444' : '';
    }
    const likesCountDiv = document.getElementById(`likes-count-${postId}`);
    if(likesCountDiv && post) likesCountDiv.innerText = `${(post.likes || []).length} likes`;
    const pvLikes = document.getElementById('pv-likes');
    if(pvLikes && post && document.getElementById('pv-heart-icon')?.getAttribute('onclick')?.includes(`'${postId}'`)){
      pvLikes.innerText = `${(post.likes || []).length} likes`;
    }
  };

  if(post){
    if(!Array.isArray(post.likes)) post.likes = [];
    post.likes = nowLiked
      ? [...new Set([...post.likes, currentUser.uid])]
      : post.likes.filter(uid => uid !== currentUser.uid);
  }
  paintPostHeart(nowLiked);
  _vbPostLikeLocks.add(postId);

  try{
    const pr = doc(db, "posts", postId);
    if(nowLiked){
      await updateDoc(pr, { likes: arrayUnion(currentUser.uid) });
      sendNotification(postOwnerUid, 'like', postId);
    }else{
      await updateDoc(pr, { likes: arrayRemove(currentUser.uid) });
    }
    return nowLiked;
  }catch(err){
    console.error('Post like save failed:', err);
    if(post){
      post.likes = wasLiked
        ? [...new Set([...post.likes, currentUser.uid])]
        : post.likes.filter(uid => uid !== currentUser.uid);
    }
    paintPostHeart(wasLiked);
    showToast('Could not save like. Check internet and retry.');
    return wasLiked;
  }finally{
    _vbPostLikeLocks.delete(postId);
  }
};

// ==========================================
// COMMENTS
// ==========================================
window.openComments = (postId,ownerUid) => {
  actComId=postId;
  actComOwn=ownerUid;
  document.getElementById('comments-modal').classList.remove('hidden');
  renderComments();
};

function renderComments(){
  const p=allPosts.find(pt=>pt.id===actComId);
  const l=document.getElementById('comments-list');
  l.innerHTML='';
  if(p && p.comments && p.comments.length>0){
    p.comments.forEach(c=>{
      const u=allUsers.find(usr=>usr.uid===c.uid)||{name:'User',avatar:'https://picsum.photos/100'};
      const d=document.createElement('div');
      d.style.display='flex';
      d.style.gap='12px';
      d.style.marginBottom='16px';
      d.innerHTML=`
        <img src="${u.avatar}" style="width:38px;height:38px;border-radius:50%;object-fit:cover;cursor:pointer;" onclick="closeModals(null);viewProfile('${u.uid}')">
        <div style="flex:1;">
          <div style="font-size:13px;line-height:1.4;">
            <strong style="cursor:pointer;" onclick="closeModals(null);viewProfile('${vbEsc(u.uid)}')">${vbEsc(u.name)}</strong> 
            <span>${vbEsc(c.text)}</span>
          </div>
          <div style="font-size:11px;color:#8892a6;margin-top:6px;display:flex;gap:16px;align-items:center;">
            <span>${formatPostDate(c.timestamp)}</span>
            <span style="font-weight:600;cursor:pointer;color:#c59b27;" onclick="replyToComment('${vbEsc(u.name).replace(/&#39;/g,"\\'")}')">Reply</span>
            ${c.uid===currentUser.uid?`<span style="font-weight:600;cursor:pointer;color:#ef4444;" onclick="deleteOwnComment('${actComId}',${JSON.stringify(c.timestamp)})">Delete</span>`:`<span style="font-weight:600;cursor:pointer;color:#ef4444;" onclick="openReportModal('comment','${actComId}','${c.uid}')">Report</span>`}
          </div>
        </div>`;
      l.appendChild(d);
    });
    l.scrollTop=l.scrollHeight;
  }else{
    l.innerHTML='<div style="text-align:center;padding:20px;color:#8892a6;">No comments yet. Be the first to comment!</div>';
  }
}

window.deleteOwnComment=async(postId,timestamp)=>{
  if(!auth.currentUser)return;const post=allPosts.find(p=>p.id===postId);if(!post)return;const target=(post.comments||[]).find(c=>c.uid===auth.currentUser.uid&&c.timestamp===timestamp);if(!target)return;
  try{await updateDoc(doc(db,'posts',postId),{comments:arrayRemove(target)});post.comments=(post.comments||[]).filter(c=>!(c.uid===auth.currentUser.uid&&c.timestamp===timestamp));renderComments();showToast('Comment deleted');}catch(e){showToast('Could not delete comment');}
};

window.replyToComment = (username) => {
  const input=document.getElementById('new-comment-text');
  input.value=`@${username} `;
  input.focus();
};

document.getElementById('post-comment-btn').addEventListener('click',async()=>{
  const t=document.getElementById('new-comment-text').value.trim();
  if(!t||!actComId) return;
  const newComment={uid:currentUser.uid,text:t,timestamp:Date.now()};
  const targetPost=allPosts.find(p=>p.id===actComId);
  if(targetPost){
    if(!targetPost.comments) targetPost.comments=[];
    targetPost.comments.push(newComment);
  }
  document.getElementById('new-comment-text').value='';
  renderComments();
  await updateDoc(doc(db,"posts",actComId),{comments:arrayUnion(newComment)});
  sendNotification(actComOwn,'comment',actComId);
});

// ==========================================
// FOLLOW LIST
// ==========================================
window.openPostLikes = (postId) => {
  const p=allPosts.find(pt=>pt.id===postId);
  if(!p||!p.likes) return;
  renderSimpleUserList(p.likes,'follow-list-container');
  document.getElementById('follow-list-title').innerText='Likes';
  document.getElementById('follow-list-modal').classList.remove('hidden');
};

window.openFollowList = (type) => {
  const uid=currentProfileViewUid||currentUser.uid;
  const u=allUsers.find(usr=>usr.uid===uid);
  if(!u) return;
  renderSimpleUserList(type==='followers'?u.followers:u.following,'follow-list-container');
  document.getElementById('follow-list-title').innerText=type==='followers'?'Followers':'Following';
  document.getElementById('follow-list-modal').classList.remove('hidden');
};

async function renderSimpleUserList(arr, contId){
  const c = document.getElementById(contId);
  if(!c) return;
  c.innerHTML = '';
  const uniqueIds = [...new Set((arr || []).filter(Boolean))];
  if(uniqueIds.length === 0){
    c.innerHTML = '<p style="padding:20px;color:#8892a6;text-align:center;">Nothing to show.</p>';
    return;
  }
  const me = allUsers.find(usr => (usr.uid || usr.id) === currentUser?.uid) || {};
  const myFollowing = Array.isArray(me.following) ? me.following : [];
  const myFollowers = Array.isArray(me.followers) ? me.followers : [];

  for(const uid of uniqueIds){
    let u = allUsers.find(usr => (usr.uid || usr.id) === uid);
    if(!u && window.vbEnsureUserLoaded){
      u = await window.vbEnsureUserLoaded(uid);
    }
    if(!u) continue;
    const isMe = uid === currentUser?.uid;
    const isFol = myFollowing.includes(uid) || (Array.isArray(u.followers) && u.followers.includes(currentUser?.uid));
    const followsMe = myFollowers.includes(uid) || (Array.isArray(u.following) && u.following.includes(currentUser?.uid));
    const btnText = isFol ? 'Following' : (followsMe ? 'Follow Back' : 'Follow');
    const btnCls = isFol ? 'vb-f-list-btn following' : (followsMe ? 'vb-f-list-btn follow-back' : 'vb-f-list-btn');

    const d = document.createElement('div');
    d.className = 'follow-list-item';
    d.style.cssText = 'display:flex;align-items:center;gap:10px;';
    d.onclick = () => { closeModals(null); viewProfile(uid); };
    d.innerHTML = `
      <img src="${vbSafeUrl(u.avatar, 'https://picsum.photos/100')}">
      <div style="flex:1;min-width:0;display:flex;flex-direction:column;">
        <span style="font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${vbEsc(u.name || 'User')}</span>
        ${followsMe && !isMe ? `<small style="font-size:10.5px;color:#b8860b;font-weight:600;">Follows you</small>` : ''}
      </div>
      ${!isMe ? `<button type="button" class="${btnCls}" data-vb-follow-uid="${vbEsc(uid)}" onclick="event.stopPropagation();window.toggleFollow('${vbEsc(uid)}',${isFol})">${btnText}</button>` : ''}`;
    c.appendChild(d);
  }
}

// ==========================================
// DELETE POST / STORY
// ==========================================
window.askDeletePost = (id) => {
  window.openProConfirm("Delete Post?",async()=>{
    document.getElementById('global-loader').classList.remove('hidden');
    await deleteDoc(doc(db,"posts",id));
    allPosts=allPosts.filter(p=>p.id!==id); window.allPosts=allPosts;
    renderHomeFeed();
    loadProfile();
    document.getElementById('global-loader').classList.add('hidden');
    showToast("Deleted");
  });
};

window.askDeleteStory = (id) => {
  window.openProConfirm("Delete Story?",async()=>{
    closeStoryViewer();
    document.getElementById('global-loader').classList.remove('hidden');
    await deleteDoc(doc(db,"stories",id));
    document.getElementById('global-loader').classList.add('hidden');
    showToast("Deleted");
  });
};

// ==========================================
// EDIT PROFILE
// ==========================================
window.openEditProfile = () => {
  const u=allUsers.find(usr=>usr.uid===currentUser.uid);
  if(u){
    document.getElementById('edit-name').value=u.name||'';
    document.getElementById('edit-bio').value=u.bio||'';
  }
  document.getElementById('edit-profile-modal').classList.remove('hidden');
};

window.saveProfile = async () => {
  const newName=document.getElementById('edit-name').value.trim();
  const newBio=document.getElementById('edit-bio').value.trim();
  document.getElementById('global-loader').classList.remove('hidden');
  try{
    await setDoc(doc(db,"users",currentUser.uid),{name:newName,bio:newBio},{merge:true});
    const myUser=allUsers.find(u=>u.uid===currentUser.uid);
    if(myUser){ myUser.name=newName; myUser.bio=newBio; }
    closeModals();
    loadProfile();
    renderHomeFeed();
    showToast("Profile Updated");
  }catch(e){ showToast("Profile update failed"); }
  document.getElementById('global-loader').classList.add('hidden');
};

// ==========================================
// UPLOAD MENU + AUDIO
// ==========================================
window.openUploadMenu = () => {
  window.vbStopAllMedia(null);
  document.getElementById('upload-menu-modal').classList.remove('hidden');
  window.vbSyncNativeLayerLock();
};

window.resumeAllAudio = () => {
  document.querySelectorAll('audio,video').forEach(media=>{
    if(media.dataset.wasPlaying==='true'){
      media.play().catch(()=>{});
      media.dataset.wasPlaying='false';
      if(media.id && media.id.startsWith('post-audio-')){
        const btn=document.getElementById(media.id.replace('post-audio-','audio-btn-'));
        if(btn){ btn.innerHTML='<i class="fas fa-volume-up"></i>'; btn.classList.add('playing'); }
      }
    }
  });
};

window.closeModals = (e) => {
  if(!e||e.target.classList.contains('modal-overlay')||e.target.classList.contains('close-btn')){
    document.querySelectorAll('.modal-overlay').forEach(m=>m.classList.add('hidden'));
    window.vbStopAllMedia(null);
    libraryAuditionAudio = null;
    const pvMedia=document.getElementById('pv-media');
    if(pvMedia){
      const pvAudio=pvMedia.querySelector('audio');
      if(pvAudio){ pvAudio.pause(); pvAudio.currentTime=0; }
      const pvVideo=pvMedia.querySelector('video');
      if(pvVideo){ pvVideo.pause(); pvVideo.currentTime=0; }
    }
    window.vbSyncNativeLayerLock();
  }
};

// ==========================================
// FILE SELECT
// ==========================================
window.triggerFileSelect = (t) => {
  window.upType=t;
  document.getElementById('upload-menu-modal').classList.add('hidden');
  const fileInput=document.getElementById('mediaFile');
  fileInput.value="";
  if(t==='post') fileInput.accept='image/*';
  else fileInput.accept='image/*,video/*';
  fileInput.click();
};

window.triggerReelSelect = () => {
  window.upType='reel';
  document.getElementById('upload-menu-modal').classList.add('hidden');
  const fileInput=document.getElementById('mediaFile');
  fileInput.value="";
  fileInput.accept='video/*,video/mp4,video/webm,video/3gpp,video/quicktime,.mp4,.webm,.mov,.m4v,.3gp,.mkv';
  fileInput.click();
};

// libraryAuditionAudio & libraryAuditionBtn declared in top STATE block

function updatePreviewAudioBadge(){
  const badge = document.getElementById('preview-audio-tap-badge');
  if(!badge) return;
  if(selMusicName){
    badge.innerHTML = `<i class="fas fa-music"></i> ${vbEsc(selMusicName)} • Tap to change`;
  }else{
    badge.innerHTML = `<i class="fas fa-music"></i> Tap photo to add audio`;
  }
}

window._vbPrevObjectUrl = null;
window.showPreviewModal = () => {
  const fileInput = document.getElementById("mediaFile");
  selFile = fileInput && fileInput.files ? fileInput.files[0] : null;
  if(!selFile) return;
  const isVid = isVideoFile(selFile);
  if(window.upType==='post' && isVid){
    showToast("Posts support photos only.");
    fileInput.value="";
    selFile=null;
    return;
  }
  if(window.upType==='reel' && !isVid){
    showToast("Reels support videos only.");
    fileInput.value="";
    selFile=null;
    return;
  }
  if(window._vbPrevObjectUrl){
    try{ URL.revokeObjectURL(window._vbPrevObjectUrl); }catch(e){}
    window._vbPrevObjectUrl = null;
  }
  const titleMap={'post':'New Post','story':'New Story','reel':'New Reel'};
  document.getElementById('preview-title').innerText=titleMap[window.upType]||'New Post';
  const u=URL.createObjectURL(selFile);
  window._vbPrevObjectUrl = u;
  const pc=document.getElementById('preview-container');
  const escFn = (s) => String(s||'').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  document.getElementById('upload-caption').style.display=(window.upType==='post'||window.upType==='reel')?'block':'none';
  window.vbStoryCloseFriendsOnly = false;
  const cfCb = document.getElementById('vb-story-cf-checkbox');
  if(cfCb) cfCb.checked = false;
  document.getElementById('vb-story-cf-toggle-wrap')?.classList.toggle('hidden', window.upType !== 'story');
  if(typeof window.vbInitPreviewPhotoFilters === 'function') window.vbInitPreviewPhotoFilters(!isVid);
  // Reveal modal FIRST so Android WebView activates hardware video surface before load()/play()!
  const pModal = document.getElementById('preview-modal');
  pModal.classList.remove('hidden');
  if(typeof window.vbSyncNativeLayerLock === 'function') window.vbSyncNativeLayerLock();

  if(isVid){
    pc.innerHTML=`
      <div class="vb-preview-vid-stage">
        <video id="preview-media-video" class="vb-no-buf" playsinline webkit-playsinline autoplay loop preload="auto" muted controls></video>
        <div class="vb-preview-vid-controls">
          <button type="button" id="vb-pv-play-btn" class="vb-pv-ctl-btn" aria-label="Play or pause preview"><i class="fa-solid fa-pause"></i></button>
          <button type="button" id="vb-pv-mute-btn" class="vb-pv-ctl-btn" aria-label="Mute or unmute preview"><i class="fa-solid fa-volume-xmark"></i></button>
        </div>
      </div>`;
    const pv = document.getElementById('preview-media-video');
    const playBtn = document.getElementById('vb-pv-play-btn');
    const muteBtn = document.getElementById('vb-pv-mute-btn');
    if(pv){
      const syncPlayIcon = () => { if(playBtn) playBtn.innerHTML = pv.paused ? '<i class="fa-solid fa-play"></i>' : '<i class="fa-solid fa-pause"></i>'; };
      const syncMuteIcon = () => { if(muteBtn) muteBtn.innerHTML = pv.muted ? '<i class="fa-solid fa-volume-xmark"></i>' : '<i class="fa-solid fa-volume-high"></i>'; };
      if(playBtn) playBtn.onclick = (ev) => {
        ev.stopPropagation();
        if(pv.paused){ pv.play().catch(()=>{}); } else { pv.pause(); }
        syncPlayIcon();
      };
      if(muteBtn) muteBtn.onclick = (ev) => {
        ev.stopPropagation();
        pv.muted = !pv.muted;
        if(!pv.muted && pv.paused) pv.play().catch(()=>{});
        syncMuteIcon();
      };
      pv.addEventListener('play', syncPlayIcon);
      pv.addEventListener('pause', syncPlayIcon);
      pv.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if(pv.paused) pv.play().catch(()=>{});
        else pv.pause();
      });
      pv.addEventListener('error', ()=>{
        pc.innerHTML=`<div class="vb-preview-fallback"><i class="fa-solid fa-film"></i><strong>Video Ready</strong><span>${escFn(selFile.name || 'Selected video')} (${formatFileSize(selFile.size)})</span><small style="color:#b9a77e;">Preview unavailable on this device codec, but you can still Publish.</small></div>`;
      }, { once: true });
      pv.src = u;
      requestAnimationFrame(() => {
        try{ pv.load(); }catch(e){}
        const pp = pv.play();
        if(pp && typeof pp.then === 'function'){
          pp.then(() => { syncPlayIcon(); syncMuteIcon(); }).catch(() => {
            pv.muted = true;
            pv.play().catch(()=>{});
            syncPlayIcon(); syncMuteIcon();
          });
        }
      });
    }
  }else{
    pc.innerHTML=`<img id="preview-media-img" src="${u}" style="cursor:pointer;" onclick="openMusicModal()" title="Tap to add audio"><button type="button" class="preview-crop-btn" onclick="event.stopPropagation();window.openPostPhotoCropper()"><i class="fa-solid fa-crop-simple"></i> Crop</button><button type="button" id="preview-audio-tap-badge" class="preview-audio-tap-badge" onclick="event.stopPropagation();openMusicModal()"><i class="fas fa-music"></i> Tap photo to add audio</button>`;
    updatePreviewAudioBadge();
  }
};

window.closeMusicModal = () => {
  if(libraryAuditionAudio){ libraryAuditionAudio.pause(); libraryAuditionAudio = null; }
  if(libraryAuditionBtn){ libraryAuditionBtn.classList.remove('playing'); libraryAuditionBtn.innerHTML='<i class="fas fa-play"></i>'; libraryAuditionBtn = null; }
  document.getElementById('music-modal').classList.add('hidden');
  window.vbSyncNativeLayerLock();
};

window.previewLibraryTrack = (url, btn) => {
  if(libraryAuditionAudio && libraryAuditionBtn === btn && !libraryAuditionAudio.paused){
    libraryAuditionAudio.pause();
    btn.classList.remove('playing');
    btn.innerHTML = '<i class="fas fa-play"></i>';
    return;
  }
  libraryAuditionAudio = new Audio(url);
  window.vbStopAllMedia(libraryAuditionAudio, { keepMutedVideos: true });
  libraryAuditionBtn = btn;
  btn.classList.add('playing');
  btn.innerHTML = '<i class="fas fa-pause"></i>';
  window.vbPlayJsAudio(libraryAuditionAudio).catch(()=>{
    btn.classList.remove('playing');
    btn.innerHTML = '<i class="fas fa-play"></i>';
    showToast('Could not play audio preview');
  });
  libraryAuditionAudio.onended = () => {
    btn.classList.remove('playing');
    btn.innerHTML = '<i class="fas fa-play"></i>';
  };
};

// MUSIC MODAL (Loads ALL audio collections with NO cap & displays ALL music together!)
const MUSIC_CACHE_KEY = 'vb_music_lib_cache_v2';
const MUSIC_CACHE_TTL_MS = 30 * 60 * 1000; // 30-min cache cuts repeated music reads to 0!
let _vbMusicCacheTs = 0;
let _vbMusicQuery = '';
let _vbMusicMatches = [];
window._vbInvalidateMusicCache = () => {
  _vbMusicCacheTs = 0;
  try {
    localStorage.removeItem('vb_music_lib_cache_v1');
    localStorage.removeItem(MUSIC_CACHE_KEY);
  } catch (e) {}
};

window.loadAdminMusicLibrary = async (force = false) => {
  if(!force && cloudMusicLibrary.length > 0 && (Date.now() - _vbMusicCacheTs) < MUSIC_CACHE_TTL_MS){
    return cloudMusicLibrary;
  }
  if(!force){
    try{
      const raw = localStorage.getItem(MUSIC_CACHE_KEY);
      if(raw){
        const parsed = JSON.parse(raw);
        if(parsed && Array.isArray(parsed.tracks) && parsed.tracks.length > 0 && (Date.now() - vbToNum(parsed.ts, 0)) < MUSIC_CACHE_TTL_MS){
          cloudMusicLibrary = parsed.tracks;
          _vbMusicCacheTs = vbToNum(parsed.ts, Date.now());
          return cloudMusicLibrary;
        }
      }
    }catch(e){}
  }
  const foundByUrl = new Map();
  const addTrack = (item) => {
    if(!item || !item.url || typeof item.url !== 'string') return;
    const cleanUrl = item.url.trim();
    if(!cleanUrl.startsWith('http')) return;
    const normKey = cleanUrl.split('?')[0];
    if(!foundByUrl.has(normKey)) foundByUrl.set(normKey, item);
  };
  // Scan ALL 6 permitted collections in parallel with NO limit() so EVERY song is loaded!
  const primaryCols = ['music', 'songs', 'music_library', 'admin_music', 'tracks', 'audio'];
  const snaps = await Promise.allSettled(
    primaryCols.map(col => getDocs(collection(db, col)))
  );
  snaps.forEach((res, idx) => {
    if(res.status !== 'fulfilled' || !res.value || res.value.empty) return;
    const collectionName = primaryCols[idx];
    res.value.forEach(d => {
      const x = d.data() || {};
      const url = x.url || x.audioUrl || x.musicUrl || x.songUrl || x.secure_url || x.downloadURL || x.fileUrl || x.src || x.audio;
      if(url){
        const ts = x.createdAt?.toMillis ? x.createdAt.toMillis() : (x.timestamp?.toMillis ? x.timestamp.toMillis() : vbToNum(x.timestamp, 0));
        addTrack({
          id: d.id,
          collectionName,
          deletable: true,
          name: x.name || x.title || x.songName || x.musicName || 'Cloud Audio',
          artist: x.artist || x.singer || x.by || 'Vibely Audio',
          url,
          createdAt: ts
        });
      }
    });
  });
  cloudMusicLibrary = [...foundByUrl.values()].sort((a,b) => {
    const dt = (b.createdAt || 0) - (a.createdAt || 0);
    if(dt !== 0) return dt;
    return String(a.name || '').localeCompare(String(b.name || ''));
  });
  _vbMusicCacheTs = Date.now();
  try { localStorage.setItem(MUSIC_CACHE_KEY, JSON.stringify({ ts: _vbMusicCacheTs, tracks: cloudMusicLibrary })); } catch (e) {}
  return cloudMusicLibrary;
};

function renderAllMusicTracks(){
  const container = document.getElementById('music-list-container');
  if(!container) return;
  const esc = s => String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  const escJs = s => String(s||'').replace(/\\/g,'\\\\').replace(/'/g,"\\'");
  container.innerHTML = '';
  container.scrollTop = 0;

  if(!_vbMusicMatches.length){
    container.innerHTML = '<p style="text-align:center;color:#8892a6;padding:24px;">No cloud songs found. Upload audio files from Admin Panel → Music.</p>';
    return;
  }
  const frag = document.createDocumentFragment();
  _vbMusicMatches.forEach(m => {
    const row = document.createElement('div');
    row.className = 'music-item';
    row.onclick = () => selectMusic(m.url, m.name);
    row.innerHTML = `
      <div class="music-info">
        <div class="music-icon"><i class="fas fa-music"></i></div>
        <div>
          <div style="font-weight:600;font-size:14px;">${esc(m.name)}</div>
          <div style="font-size:11.5px;color:#8892a6;">${esc(m.artist)}</div>
        </div>
      </div>
      <div class="music-item-actions">
        <button type="button" class="music-preview-btn" onclick="event.stopPropagation();previewLibraryTrack('${escJs(m.url)}',this)" aria-label="Preview audio"><i class="fas fa-play"></i></button>
        <button type="button" class="music-select-btn" onclick="event.stopPropagation();selectMusic('${escJs(m.url)}','${escJs(m.name)}')">Save</button>
      </div>`;
    frag.appendChild(row);
  });
  const footer = document.createElement('div');
  footer.className = 'vb-music-loader';
  footer.innerHTML = `<span style="font-size:11.5px;color:#8892a6;">Showing all ${_vbMusicMatches.length} audios</span><button type="button" class="vb-music-refresh-btn" onclick="window.vbRefreshMusicModal()"><i class="fa-solid fa-rotate"></i> Refresh</button>`;
  frag.appendChild(footer);
  container.appendChild(frag);
}

window.vbRefreshMusicModal = async () => {
  const container = document.getElementById('music-list-container');
  if(container) container.innerHTML = '<div class="spinner" style="margin:20px auto;"></div><p style="text-align:center;color:#8892a6;font-size:12px;">Refreshing all audios...</p>';
  await window.loadAdminMusicLibrary(true);
  const pill = document.getElementById('music-count-pill');
  if(pill) pill.textContent = `(${cloudMusicLibrary.length})`;
  window.filterMusic(_vbMusicQuery);
};

window.openMusicModal = async () => {
  window.vbStopAllMedia(null, { keepMutedVideos: true });
  const container = document.getElementById('music-list-container');
  container.innerHTML = '<div class="spinner" style="margin:20px auto;"></div><p style="text-align:center;color:#8892a6;font-size:12px;">Loading all audios...</p>';
  document.getElementById('music-modal').classList.remove('hidden');
  await window.loadAdminMusicLibrary(false);
  const pill = document.getElementById('music-count-pill');
  if(pill) pill.textContent = `(${cloudMusicLibrary.length})`;
  window.filterMusic('');
};

window.filterMusic = (q) => {
  _vbMusicQuery = (q || '').toLowerCase();
  _vbMusicMatches = cloudMusicLibrary.filter(m =>
    (m.name || '').toLowerCase().includes(_vbMusicQuery) ||
    (m.artist || '').toLowerCase().includes(_vbMusicQuery)
  );
  renderAllMusicTracks();
};

window.handleLocalAudioUpload = (e) => {
  const file=e.target.files[0];
  if(!file||!file.type.startsWith('audio/')) return showToast("Please select a valid audio file.");
  selAudioFile=file;
  selMusicName=file.name.replace(/\.[^/.]+$/,'');
  selMusicUrl=URL.createObjectURL(file);
  document.getElementById('selected-music-name').innerText=selMusicName;
  document.getElementById('selected-music-container').style.display='inline-flex';
  updatePreviewAudioBadge();
  closeMusicModal();
  previewAudioObj=new Audio(selMusicUrl);
  window.vbPlayJsAudio(previewAudioObj);
  showToast('🎵 Audio saved! Tap Publish to share.');
  e.target.value="";
};

window.selectMusic = (url,name) => {
  selMusicUrl=url;
  selMusicName=name;
  selAudioFile=null;
  document.getElementById('selected-music-name').innerText=name;
  document.getElementById('selected-music-container').style.display='inline-flex';
  updatePreviewAudioBadge();
  closeMusicModal();
  previewAudioObj=new Audio(url);
  window.vbPlayJsAudio(previewAudioObj);
  showToast('🎵 Audio selected! Tap Publish.');
};

window.removeSelectedMusic = () => {
  selMusicUrl=null;
  selMusicName="";
  selAudioFile=null;
  document.getElementById('selected-music-container').style.display='none';
  updatePreviewAudioBadge();
  if(previewAudioObj){ previewAudioObj.pause(); previewAudioObj=null; }
};

// ==========================================
// SMART IMAGE & VIDEO COMPRESSION (Saves Cloudinary Storage)
// ==========================================
function formatFileSize(bytes){
  if(!bytes) return '0 KB';
  if(bytes >= 1048576) return (bytes / 1048576).toFixed(2) + ' MB';
  return Math.max(1, Math.round(bytes / 1024)) + ' KB';
}

const compressImage = async (file, maxDim = 1080, quality = 0.72) => {
  if(!file || !file.type.startsWith('image/')) return file;
  return new Promise((res)=>{
    const r=new FileReader();
    r.readAsDataURL(file);
    r.onload=ev=>{
      const img=new Image();
      img.src=ev.target.result;
      img.onload=()=>{
        try{
          const longest = Math.max(img.width, img.height);
          const s = longest > maxDim ? maxDim / longest : 1;
          const c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(img.width * s));
          c.height = Math.max(1, Math.round(img.height * s));
          const ctx = c.getContext('2d');
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, c.width, c.height);
          const outName = (file.name || 'photo.jpg').replace(/\.[^/.]+$/, '') + '.jpg';
          c.toBlob(b=>{
            if(!b) return res(file);
            if(b.size >= file.size && s === 1) return res(file);
            res(new File([b], outName, {type:'image/jpeg'}));
          }, 'image/jpeg', quality);
        }catch(err){ res(file); }
      };
      img.onerror=()=>res(file);
    };
    r.onerror=()=>res(file);
  });
};

const compressVideo = async (file, onProgress = ()=>{}, options = {}) => {
  if(!file || !isVideoFile(file)) return file;
  // Skip tiny videos already under 1.8 MB
  if(file.size < 1.8 * 1024 * 1024) return file;
  if(typeof MediaRecorder === 'undefined' || !HTMLCanvasElement.prototype.captureStream) return file;

  const maxDim = options.maxDim || 720;
  const videoBps = options.videoBps || 900000;
  const mimeCandidates = [
    'video/mp4',
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=vp9,opus',
    'video/webm'
  ];
  const chosenMime = mimeCandidates.find(m => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m));
  if(!chosenMime) return file;

  return new Promise((resolve)=>{
    const video = document.createElement('video');
    const srcUrl = URL.createObjectURL(file);
    video.src = srcUrl;
    video.playsInline = true;
    video.preload = 'auto';

    let finished = false;
    let rafId = null;
    let recorder = null;
    let audioCtx = null;

    const cleanup = (resultFile) => {
      if(finished) return;
      finished = true;
      if(typeof options.onCancelReady === 'function') options.onCancelReady(null, null);
      if(rafId) cancelAnimationFrame(rafId);
      try{ video.pause(); }catch(e){}
      try{ if(recorder && recorder.state !== 'inactive') recorder.stop(); }catch(e){}
      try{ if(audioCtx) audioCtx.close(); }catch(e){}
      try{ URL.revokeObjectURL(srcUrl); }catch(e){}
      resolve(resultFile);
    };

    if(typeof options.onCancelReady === 'function'){
      options.onCancelReady(
        () => cleanup(file),
        () => cleanup(null)
      );
    }

    // Safety timeout (max 90s)
    const hardTimer = setTimeout(()=>cleanup(file), 90000);

    video.onerror = () => { clearTimeout(hardTimer); cleanup(file); };
    video.onloadedmetadata = async () => {
      try{
        const duration = video.duration || 0;
        // Very long videos (>75s) skip real-time client re-encode so user isn't stuck waiting
        if(!duration || duration > 75){
          clearTimeout(hardTimer);
          return cleanup(file);
        }
        const longest = Math.max(video.videoWidth || 720, video.videoHeight || 1280);
        const scale = longest > maxDim ? maxDim / longest : 1;
        const w = Math.max(2, Math.round((video.videoWidth || 720) * scale) & ~1);
        const h = Math.max(2, Math.round((video.videoHeight || 1280) * scale) & ~1);
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        const ctx = canvas.getContext('2d');

        const canvasStream = canvas.captureStream(24);
        const tracks = [...canvasStream.getVideoTracks()];

        // Capture audio silently via AudioContext so speakers stay quiet
        try{
          const AudioCtx = window.AudioContext || window.webkitAudioContext;
          if(AudioCtx){
            audioCtx = new AudioCtx();
            const source = audioCtx.createMediaElementSource(video);
            const dest = audioCtx.createMediaStreamDestination();
            source.connect(dest);
            dest.stream.getAudioTracks().forEach(t => tracks.push(t));
            video.muted = false;
            video.volume = 1;
          }else{
            video.muted = true;
          }
        }catch(audioErr){
          video.muted = true;
        }

        const combinedStream = new MediaStream(tracks);
        const chunks = [];
        recorder = new MediaRecorder(combinedStream, {
          mimeType: chosenMime,
          videoBitsPerSecond: videoBps,
          audioBitsPerSecond: 96000
        });
        recorder.ondataavailable = (ev) => { if(ev.data && ev.data.size > 0) chunks.push(ev.data); };
        recorder.onerror = () => { clearTimeout(hardTimer); cleanup(file); };
        recorder.onstop = () => {
          clearTimeout(hardTimer);
          if(finished) return;
          const outBlob = new Blob(chunks, { type: chosenMime.split(';')[0] });
          if(outBlob.size > 10000 && outBlob.size < file.size * 0.95){
            const ext = chosenMime.includes('mp4') ? '.mp4' : '.webm';
            const outName = (file.name || 'video').replace(/\.[^/.]+$/, '') + '_cmp' + ext;
            cleanup(new File([outBlob], outName, { type: outBlob.type }));
          }else{
            cleanup(file);
          }
        };

        const drawFrame = () => {
          if(finished || video.paused || video.ended) return;
          ctx.drawImage(video, 0, 0, w, h);
          const pct = Math.min(99, Math.round((video.currentTime / duration) * 100));
          onProgress(pct);
          rafId = requestAnimationFrame(drawFrame);
        };

        video.onended = () => {
          onProgress(100);
          try{ if(recorder && recorder.state !== 'inactive') recorder.stop(); }catch(e){ cleanup(file); }
        };

        recorder.start(250);
        await video.play();
        drawFrame();
      }catch(err){
        clearTimeout(hardTimer);
        cleanup(file);
      }
    };
  });
};

// ==========================================
// CLOUDINARY UPLOAD
// ==========================================
const uploadWithProgress = (file,configKey,onProgress,onXhrReady) => {
  return new Promise((resolve,reject)=>{
    const cfg=window.CLOUDINARY_CONFIG[configKey];
    if(!cfg) return reject(new Error('Invalid Cloudinary config: '+configKey));
    const xhr=new XMLHttpRequest();
    if(typeof onXhrReady === 'function') onXhrReady(xhr);
    xhr.open('POST',`https://api.cloudinary.com/v1_1/${cfg.cloudName}/auto/upload`);
    xhr.upload.onprogress=(e)=>{
      if(e.lengthComputable) onProgress(Math.round((e.loaded/e.total)*100));
    };
    xhr.onload=()=>{
      if(xhr.status===200) resolve(JSON.parse(xhr.responseText));
      else reject(new Error('Upload failed'));
    };
    xhr.onerror=()=>reject(new Error('Network error'));
    xhr.onabort=()=>{
      const err = new Error('CANCELLED');
      err.isCancelled = true;
      reject(err);
    };
    const fd=new FormData();
    fd.append("file",file);
    fd.append("upload_preset",cfg.uploadPreset);
    xhr.send(fd);
  });
};

// ==========================================
// INSTAGRAM-STYLE NON-BLOCKING BACKGROUND UPLOAD MANAGER
// ==========================================
window.vbUploadJobs = new Map();
let _vbUploadSeq = 0;

window.vbHasActiveUploads = () => {
  for(const job of window.vbUploadJobs.values()){
    if(!job.finished) return true;
  }
  return false;
};

function _vbEscAttr(s){
  return String(s || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

function captureVideoThumb(file){
  return new Promise((resolve)=>{
    let done = false;
    const finish = (val) => { if(done) return; done = true; resolve(val); };
    const timer = setTimeout(()=>finish(null), 2500);
    try{
      const url = URL.createObjectURL(file);
      const v = document.createElement('video');
      v.muted = true;
      v.playsInline = true;
      v.preload = 'metadata';
      v.src = url;
      const grab = () => {
        try{
          const c = document.createElement('canvas');
          c.width = 96; c.height = 96;
          const ctx = c.getContext('2d');
          const vw = v.videoWidth || 96, vh = v.videoHeight || 96;
          const sc = Math.max(96 / vw, 96 / vh);
          const dw = vw * sc, dh = vh * sc;
          ctx.drawImage(v, (96 - dw) / 2, (96 - dh) / 2, dw, dh);
          const out = c.toDataURL('image/jpeg', 0.72);
          clearTimeout(timer); URL.revokeObjectURL(url); finish(out);
        }catch(e){
          clearTimeout(timer); URL.revokeObjectURL(url); finish(null);
        }
      };
      v.onloadeddata = () => {
        try{
          if(v.duration && isFinite(v.duration) && v.duration > 0.25){
            v.onseeked = grab;
            v.currentTime = 0.1;
          }else{ grab(); }
        }catch(e){ grab(); }
      };
      v.onerror = () => { clearTimeout(timer); URL.revokeObjectURL(url); finish(null); };
      try{ v.load(); }catch(e){}
    }catch(e){
      clearTimeout(timer); finish(null);
    }
  });
}

function vbGetUploadTray(){
  let tray = document.getElementById('vb-upload-tray');
  if(!tray){
    tray = document.createElement('div');
    tray.id = 'vb-upload-tray';
    tray.setAttribute('aria-live', 'polite');
    document.body.appendChild(tray);
  }
  return tray;
}

window.vbDismissUploadJob = (jobId) => {
  const job = window.vbUploadJobs.get(jobId);
  if(!job) return;
  if(job.autoTimer){ clearTimeout(job.autoTimer); job.autoTimer = null; }
  if(job.el){
    job.el.classList.add('is-leaving');
    setTimeout(()=>job.el.remove(), 260);
  }
  if(job.revokeUrl){
    try{ URL.revokeObjectURL(job.revokeUrl); }catch(e){}
    job.revokeUrl = null;
  }
  window.vbUploadJobs.delete(jobId);
};

window.vbSkipUploadCompress = (jobId) => {
  const job = window.vbUploadJobs.get(jobId);
  if(job && typeof job.skipCompressFn === 'function'){
    job.skipCompressFn();
    job.skipCompressFn = null;
    if(job.skipBtn) job.skipBtn.style.display = 'none';
  }
};

window.vbCancelUploadJob = (jobId) => {
  const job = window.vbUploadJobs.get(jobId);
  if(!job) return;
  if(job.finished){ window.vbDismissUploadJob(jobId); return; }
  job.cancelled = true;
  if(typeof job.abortCompressFn === 'function'){
    try{ job.abortCompressFn(); }catch(e){}
  }
  if(job.activeXhr){
    try{ job.activeXhr.abort(); }catch(e){}
  }
  job.fail('Upload cancelled', 'Cancelled', true);
};

function vbCreateUploadJob({ label = 'Uploading...', sub = 'Starting in background...', icon = 'fa-cloud-arrow-up', file = null, isVideo = false, thumbUrl = null } = {}){
  const id = 'vbup_' + (++_vbUploadSeq);
  const tray = vbGetUploadTray();
  const el = document.createElement('div');
  el.className = 'vb-upload-card';
  el.id = id;
  let revokeUrl = null;
  let initialThumbHtml = `<i class="fa-solid ${icon}"></i>`;
  if(thumbUrl){
    initialThumbHtml = `<img src="${_vbEscAttr(thumbUrl)}" alt="">`;
  }else if(file && !isVideo && file.type && file.type.startsWith('image/')){
    const u = URL.createObjectURL(file);
    revokeUrl = u;
    initialThumbHtml = `<img src="${_vbEscAttr(u)}" alt="">`;
  }

  el.innerHTML = `
    <div class="vb-up-thumb">${initialThumbHtml}</div>
    <div class="vb-up-body">
      <div class="vb-up-top">
        <span class="vb-up-status">${_vbEscAttr(label)}</span>
        <span class="vb-up-pct">0%</span>
      </div>
      <div class="vb-up-sub">${_vbEscAttr(sub)}</div>
      <div class="vb-up-track"><div class="vb-up-fill"></div></div>
    </div>
    <div class="vb-up-actions">
      <button type="button" class="vb-up-btn skip" style="display:none;" onclick="window.vbSkipUploadCompress('${id}')">Skip</button>
      <button type="button" class="vb-up-btn view" style="display:none;">View</button>
      <button type="button" class="vb-up-close" aria-label="Cancel or close" onclick="window.vbCancelUploadJob('${id}')"><i class="fa-solid fa-xmark"></i></button>
    </div>`;
  tray.prepend(el);

  const job = {
    id, el, revokeUrl, finished: false, cancelled: false,
    activeXhr: null, skipCompressFn: null, abortCompressFn: null, autoTimer: null,
    statusEl: el.querySelector('.vb-up-status'),
    pctEl: el.querySelector('.vb-up-pct'),
    subEl: el.querySelector('.vb-up-sub'),
    fillEl: el.querySelector('.vb-up-fill'),
    skipBtn: el.querySelector('.vb-up-btn.skip'),
    viewBtn: el.querySelector('.vb-up-btn.view'),
    thumbEl: el.querySelector('.vb-up-thumb'),
    setProgress(pct, statusText, subText){
      if(job.finished || job.cancelled) return;
      const p = Math.max(0, Math.min(100, Math.round(pct || 0)));
      if(statusText !== undefined) job.statusEl.textContent = statusText;
      if(subText !== undefined) job.subEl.textContent = subText;
      job.pctEl.textContent = p + '%';
      job.fillEl.style.width = p + '%';
    },
    setCompressHandlers(skipFn, abortFn){
      job.skipCompressFn = skipFn || null;
      job.abortCompressFn = abortFn || null;
      job.skipBtn.style.display = skipFn ? 'inline-block' : 'none';
    },
    setXhr(xhr){
      job.activeXhr = xhr || null;
      if(job.cancelled && xhr){ try{ xhr.abort(); }catch(e){} }
    },
    complete(statusText, subText, onView){
      if(job.finished) return;
      job.finished = true;
      job.skipCompressFn = null;
      job.abortCompressFn = null;
      job.activeXhr = null;
      job.skipBtn.style.display = 'none';
      el.classList.add('is-done');
      job.statusEl.textContent = statusText || 'Posted!';
      job.subEl.textContent = subText || 'Tap View to open';
      job.pctEl.textContent = '✓';
      job.fillEl.style.width = '100%';
      if(typeof onView === 'function'){
        job.viewBtn.style.display = 'inline-block';
        job.viewBtn.onclick = () => {
          window.vbDismissUploadJob(id);
          onView();
        };
      }
      job.autoTimer = setTimeout(()=>window.vbDismissUploadJob(id), 4500);
    },
    fail(statusText, subText, autoClose = false){
      if(job.finished) return;
      job.finished = true;
      job.skipCompressFn = null;
      job.abortCompressFn = null;
      job.activeXhr = null;
      job.skipBtn.style.display = 'none';
      job.viewBtn.style.display = 'none';
      el.classList.add('is-error');
      job.statusEl.textContent = statusText || 'Upload failed';
      job.subEl.textContent = subText || 'Tap × to close';
      job.pctEl.textContent = '!';
      if(autoClose){
        job.autoTimer = setTimeout(()=>window.vbDismissUploadJob(id), 2200);
      }
    }
  };
  window.vbUploadJobs.set(id, job);

  if(file && isVideo){
    captureVideoThumb(file).then(dataUrl => {
      if(dataUrl && job.thumbEl && window.vbUploadJobs.has(id)){
        job.thumbEl.innerHTML = `<img src="${dataUrl}" alt="">`;
      }
    });
  }
  return job;
}

// ==========================================
// PUBLISH MEDIA (Non-Blocking Instagram-Style Background Upload)
// ==========================================
window.publishMedia = async () => {
  if(!currentUser) return false;
  if(window.upType==='reel') return handleReelPublish();
  const file=selFile;
  if(!file) return false;
  return handlePostStoryPublish(file);
};

function clearUploadComposerUI(){
  selFile=null;
  const fi = document.getElementById("mediaFile");
  if(fi) fi.value="";
  const capEl = document.getElementById('upload-caption');
  if(capEl) capEl.value="";
  removeSelectedMusic();
  window.upType='';
  if(window._vbPrevObjectUrl){
    try{ URL.revokeObjectURL(window._vbPrevObjectUrl); }catch(e){}
    window._vbPrevObjectUrl = null;
  }
}

async function handlePostStoryPublish(file){
  const jobType = window.upType === 'story' ? 'story' : 'post';
  const uid = currentUser.uid;
  const captionVal = document.getElementById('upload-caption')?.value || '';
  const finalMusicUrlInit = selMusicUrl;
  const finalMusicNameInit = selMusicName;
  const audioFileSnap = selAudioFile;
  const isCloseFriendsSnap = !!window.vbStoryCloseFriendsOnly;
  const selectedFilterSnap = window.vbSelectedPhotoFilter || 'none';
  const isVidUp = isVideoFile(file);

  if(jobType==='post'){
    const todayStr=new Date().toDateString();
    let todaysPostCount=0;
    allPosts.forEach(p=>{
      if(p.uid===uid && p.timestamp){
        let postDateStr=p.timestamp.toMillis?new Date(p.timestamp.toMillis()).toDateString():new Date(p.timestamp).toDateString();
        if(postDateStr===todayStr) todaysPostCount++;
      }
    });
    if(todaysPostCount >= (3 + (window.vbExtraPostsToday || 0))){
      showToast(`⚠️ You can upload up to 3 posts per day!`);
      document.getElementById('preview-modal').classList.add('hidden');
      clearUploadComposerUI();
      return false;
    }
  }

  // Close composer immediately so user can freely keep using the app like Instagram!
  if(previewAudioObj){ previewAudioObj.pause(); previewAudioObj=null; }
  document.getElementById('preview-modal').classList.add('hidden');
  clearUploadComposerUI();

  const job = vbCreateUploadJob({
    label: jobType==='post' ? 'Uploading Post...' : 'Uploading Story...',
    sub: isVidUp ? 'Preparing video in background...' : 'App ready to use while uploading',
    icon: jobType==='post' ? 'fa-image' : 'fa-circle-notch',
    file,
    isVideo: isVidUp
  });
  showToast(jobType==='post' ? 'Post uploading in background...' : 'Story uploading in background...');

  (async () => {
    let finalMusicUrl = finalMusicUrlInit;
    try{
      const uRef = doc(db, "users", uid);
      const uSnap = await getDoc(uRef);
      const uData = uSnap.exists() ? uSnap.data() : {};

      let compFile = file;
      if(!isVidUp && file.type && file.type.startsWith('image/')){
        job.setProgress(5, 'Preparing Photo...', 'Optimizing image...');
        compFile = await compressImage(file, 1080, 0.72);
        if(selectedFilterSnap && selectedFilterSnap !== 'none' && typeof window.vbBakePhotoFilter === 'function'){
          job.setProgress(12, 'Applying Filter...', 'Almost ready...');
          compFile = await window.vbBakePhotoFilter(compFile, selectedFilterSnap);
        }
      }else if(isVidUp){
        job.setProgress(2, 'Compressing Story...', 'You can keep using the app');
        compFile = await compressVideo(file, (pct)=>{
          job.setProgress(pct * 0.45, 'Compressing Story...', 'You can keep using the app');
        }, {
          maxDim: 720,
          videoBps: 850000,
          onCancelReady: (skipFn, abortFn) => job.setCompressHandlers(skipFn, abortFn)
        });
        if(job.cancelled || !compFile) return;
      }

      const savedInfo = compFile.size < file.size
        ? `${formatFileSize(file.size)} → ${formatFileSize(compFile.size)}`
        : formatFileSize(compFile.size);
      const data = await uploadWithProgress(compFile, "postStory", (pct)=>{
        const p = isVidUp ? (45 + pct * 0.50) : (audioFileSnap ? pct * 0.48 : pct * 0.92);
        job.setProgress(Math.min(95, p), jobType==='post' ? 'Uploading Post...' : 'Uploading Story...', savedInfo);
      }, (xhr) => job.setXhr(xhr));
      if(job.cancelled) return;

      const finalMediaUrl = optimizeCloudinaryUrl(data.secure_url, isVidUp ? 'video' : 'image');
      if(audioFileSnap){
        const audioData = await uploadWithProgress(audioFileSnap, "postStory", (pct)=>{
          job.setProgress(50 + pct * 0.42, 'Uploading Audio...', finalMusicNameInit || 'Custom audio');
        }, (xhr) => job.setXhr(xhr));
        if(job.cancelled) return;
        finalMusicUrl = audioData.secure_url;
      }

      job.setProgress(97, 'Publishing...', 'Saving to Vibely...');
      const newMediaDoc = {
        uid,
        mediaUrl: finalMediaUrl,
        caption: captionVal,
        timestamp: serverTimestamp(),
        views: 0,
        ...(finalMusicUrl && { musicUrl: finalMusicUrl, musicName: finalMusicNameInit }),
        ...(jobType==='story' && {
          expiresAt: new Date(Date.now() + 24*60*60*1000),
          viewers: [], likes: [], comments: [],
          closeFriendsOnly: isCloseFriendsSnap
        })
      };
      const docRef = await addDoc(collection(db, jobType==='post' ? 'posts' : 'stories'), newMediaDoc);

      if(jobType==='post'){
        if(!allPosts.find(x=>x.id===docRef.id)){
          allPosts.unshift({ id: docRef.id, ...newMediaDoc, timestamp: Date.now() });
        }
        if(document.getElementById('home-page')?.classList.contains('active') && document.getElementById('home-page').scrollTop < 120){
          renderHomeFeed();
        }
        await updateDoc(uRef, { postCount: (uData.postCount || 0) + 1 }).catch(()=>{});
        job.complete('Post Published!', 'Tap View to see your post', ()=>{
          window.navigateTo('home');
          renderHomeFeed();
          document.getElementById('home-page')?.scrollTo({ top: 0, behavior: 'smooth' });
        });
        showToast("Post Published!");
      }else{
        await updateDoc(uRef, { lastStoryAt: Date.now() }).catch(()=>{});
        if(typeof window.vbRefreshStoriesFromServer === 'function') window.vbRefreshStoriesFromServer();
        job.complete('Story Posted!', 'Tap View to watch your story', ()=>{
          window.startStoryViewer(uid, true);
        });
        showToast("Story Uploaded Successfully!");
      }
      if(typeof window.vbRecordDailyUpload === 'function') await window.vbRecordDailyUpload(jobType);
      if(typeof window.vbRecordWeeklyMission === 'function') await window.vbRecordWeeklyMission(jobType);
      if(typeof window.vbRecordCreatorMilestone === 'function') await window.vbRecordCreatorMilestone(jobType);
    }catch(e){
      if(job.cancelled || e?.isCancelled) return;
      console.error(e);
      job.fail('Upload failed', e?.message || 'Check internet connection');
      showToast("Upload failed.");
    }
  })();

  return { queued: true };
}

// REEL PUBLISH (Telegram + Cloudflare Worker | 15MB Max | Auto-Compress | No Daily Limit | Background)
const TG_WORKER_ORIGIN = "https://vibely-video.sudiptak503.workers.dev";
const MAX_REEL_BYTES = 15 * 1024 * 1024;  // 15 MB max after compression
const HARD_RAW_BYTES = 50 * 1024 * 1024;  // Block huge raw files immediately so phone RAM stays safe

async function handleReelPublish(){
  const fileInput = document.getElementById("mediaFile");
  const file = (selFile && isVideoFile(selFile)) ? selFile : (fileInput && fileInput.files ? fileInput.files[0] : null);
  if(!file || !currentUser) return false;
  document.getElementById('preview-modal').classList.add('hidden');

  if(file.size > HARD_RAW_BYTES){
    showToast("⚠️ Video is too large! Please select a video around 15–20 MB.");
    clearUploadComposerUI();
    return false;
  }

  // Snapshot all data & immediately free the app (Instagram-style background upload)
  const uid = currentUser.uid;
  const captionVal = document.getElementById('upload-caption')?.value || '';
  if(previewAudioObj){ previewAudioObj.pause(); previewAudioObj=null; }
  clearUploadComposerUI();

  const job = vbCreateUploadJob({
    label: 'Uploading Reel...',
    sub: 'You can keep using the app',
    icon: 'fa-clapperboard',
    file,
    isVideo: true
  });
  showToast('Reel uploading in background...');

  (async () => {
    try{
      let compReelFile = file;
      if(file.size > 1.5 * 1024 * 1024){
        const targetBps = file.size > MAX_REEL_BYTES ? 480000 : 650000;
        job.setProgress(2, 'Compressing Reel...', 'You can keep using the app');
        compReelFile = await compressVideo(file, (pct)=>{
          job.setProgress(pct * 0.45, 'Compressing Reel...', 'You can keep using the app');
        }, {
          maxDim: 720,
          videoBps: targetBps,
          onCancelReady: (skipFn, abortFn) => job.setCompressHandlers(skipFn, abortFn)
        });
        if(job.cancelled || !compReelFile) return;
      }

      // Strict 15 MB limit enforced after compression
      if(compReelFile.size > MAX_REEL_BYTES){
        const mb = (compReelFile.size / (1024 * 1024)).toFixed(1);
        job.fail('Video too large', `${mb} MB — Maximum Reel size is 15 MB!`);
        showToast(`⚠️ Video size is ${mb} MB. Maximum Reel upload size is 15 MB!`);
        return;
      }

      const savedInfo = compReelFile.size < file.size
        ? `${formatFileSize(file.size)} → ${formatFileSize(compReelFile.size)}`
        : formatFileSize(compReelFile.size);
      job.setProgress(46, 'Uploading Reel...', savedInfo);

      const isWebm = (compReelFile.type && compReelFile.type.includes('webm')) || /\.webm$/i.test(compReelFile.name || '');
      const uploadName = isWebm ? 'vibely_reel.webm' : 'vibely_reel.mp4';

      const fd = new FormData();
      fd.append("file", compReelFile, uploadName);
      fd.append("caption", captionVal);

      const res = await new Promise((resolve, reject)=>{
        const xhr = new XMLHttpRequest();
        job.setXhr(xhr);
        xhr.open('POST', TG_WORKER_ORIGIN + '/upload');
        xhr.upload.onprogress = (e)=>{
          if(e.lengthComputable){
            const pct = Math.min(96, Math.round(45 + (e.loaded / e.total) * 51));
            job.setProgress(pct, 'Uploading Reel...', savedInfo);
          }
        };
        xhr.onload = ()=>{
          try{
            const parsed = JSON.parse(xhr.responseText || '{}');
            if(xhr.status === 200 && parsed.ok && parsed.url) resolve(parsed);
            else reject(new Error(parsed.error || 'Upload failed'));
          }catch(err){
            reject(new Error('Invalid server response'));
          }
        };
        xhr.onerror = ()=>reject(new Error('Network error'));
        xhr.onabort = ()=>{
          const err = new Error('CANCELLED');
          err.isCancelled = true;
          reject(err);
        };
        xhr.send(fd);
      });
      if(job.cancelled) return;

      job.setProgress(98, 'Saving Reel...', 'Almost done...');
      const reelDoc = {
        uid,
        mediaUrl: res.url,
        source: "telegram_worker",
        caption: captionVal,
        timestamp: serverTimestamp(),
        likes: [],
        comments: []
      };
      const docRef = await addDoc(collection(db, "reels"), reelDoc);
      if(!Array.isArray(window.allReelsGlobal)) window.allReelsGlobal = [];
      if(!window.allReelsGlobal.find(r=>r.id===docRef.id)){
        window.allReelsGlobal.unshift({ id: docRef.id, ...reelDoc, timestamp: Date.now() });
      }
      job.complete('Reel Published!', 'Tap View to watch your reel', ()=>{
        window.navigateTo('reels', docRef.id);
      });
      showToast("Reel Published Successfully!");
      if(typeof window.vbRecordDailyUpload === 'function') await window.vbRecordDailyUpload('reel');
      if(typeof window.vbRecordWeeklyMission === 'function') await window.vbRecordWeeklyMission('reel');
      if(typeof window.vbRecordCreatorMilestone === 'function') await window.vbRecordCreatorMilestone('reel');
    }catch(e){
      if(job.cancelled || e?.isCancelled) return;
      console.error(e);
      job.fail('Reel Upload failed', e?.message || 'Check connection and try again');
      showToast("Reel Upload failed: " + (e?.message || "Try again"));
    }
  })();

  return { queued: true };
}

// ==========================================
// PROFILE PHOTO CROPPER + COMPRESSED UPLOAD
// ==========================================
const avatarCropState = {
  img: null,
  zoom: 1,
  baseScale: 1,
  offsetX: 0,
  offsetY: 0,
  rotation: 0,
  dragging: false,
  lastX: 0,
  lastY: 0,
  pinchDist: 0,
  initialized: false
};

function clampAvatarOffset(){
  if(!avatarCropState.img) return;
  const size = 260;
  const rot90 = (avatarCropState.rotation % 180) !== 0;
  const iw = rot90 ? avatarCropState.img.height : avatarCropState.img.width;
  const ih = rot90 ? avatarCropState.img.width : avatarCropState.img.height;
  const scale = avatarCropState.baseScale * avatarCropState.zoom;
  const maxX = Math.max(0, (iw * scale - size) / 2);
  const maxY = Math.max(0, (ih * scale - size) / 2);
  avatarCropState.offsetX = Math.max(-maxX, Math.min(maxX, avatarCropState.offsetX));
  avatarCropState.offsetY = Math.max(-maxY, Math.min(maxY, avatarCropState.offsetY));
}

function drawAvatarCropCanvas(){
  const canvas = document.getElementById('avatar-crop-canvas');
  if(!canvas || !avatarCropState.img) return;
  const ctx = canvas.getContext('2d');
  const size = canvas.width;
  clampAvatarOffset();
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = '#0e0b06';
  ctx.fillRect(0, 0, size, size);

  const scale = avatarCropState.baseScale * avatarCropState.zoom;
  ctx.save();
  ctx.translate(size / 2 + avatarCropState.offsetX, size / 2 + avatarCropState.offsetY);
  ctx.rotate((avatarCropState.rotation * Math.PI) / 180);
  ctx.scale(scale, scale);
  ctx.drawImage(avatarCropState.img, -avatarCropState.img.width / 2, -avatarCropState.img.height / 2);
  ctx.restore();

  // Dark vignette outside circular crop area
  ctx.save();
  ctx.fillStyle = 'rgba(8, 6, 3, 0.58)';
  ctx.beginPath();
  ctx.rect(0, 0, size, size);
  ctx.arc(size / 2, size / 2, size / 2 - 6, 0, Math.PI * 2, true);
  ctx.fill();
  ctx.restore();

  // Subtle rule-of-thirds guides inside circle
  ctx.save();
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2 - 6, 0, Math.PI * 2);
  ctx.clip();
  ctx.strokeStyle = 'rgba(246, 220, 122, 0.25)';
  ctx.lineWidth = 1;
  [size / 3, (size * 2) / 3].forEach(pos => {
    ctx.beginPath(); ctx.moveTo(pos, 0); ctx.lineTo(pos, size); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, pos); ctx.lineTo(size, pos); ctx.stroke();
  });
  ctx.restore();

  // Luxury gold circle frame
  ctx.save();
  ctx.strokeStyle = '#f6dc7a';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2 - 6, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function initAvatarCropEvents(){
  if(avatarCropState.initialized) return;
  const stage = document.getElementById('avatar-crop-stage');
  const zoomSlider = document.getElementById('avatar-crop-zoom');
  if(!stage || !zoomSlider) return;
  avatarCropState.initialized = true;

  zoomSlider.addEventListener('input', ()=>{
    avatarCropState.zoom = parseFloat(zoomSlider.value) || 1;
    drawAvatarCropCanvas();
  });

  // Mouse drag
  stage.addEventListener('mousedown', (e)=>{
    avatarCropState.dragging = true;
    avatarCropState.lastX = e.clientX;
    avatarCropState.lastY = e.clientY;
  });
  window.addEventListener('mousemove', (e)=>{
    if(!avatarCropState.dragging) return;
    avatarCropState.offsetX += (e.clientX - avatarCropState.lastX);
    avatarCropState.offsetY += (e.clientY - avatarCropState.lastY);
    avatarCropState.lastX = e.clientX;
    avatarCropState.lastY = e.clientY;
    drawAvatarCropCanvas();
  });
  window.addEventListener('mouseup', ()=>{ avatarCropState.dragging = false; });

  // Touch drag & pinch-to-zoom
  stage.addEventListener('touchstart', (e)=>{
    if(e.touches.length === 1){
      avatarCropState.dragging = true;
      avatarCropState.lastX = e.touches[0].clientX;
      avatarCropState.lastY = e.touches[0].clientY;
    }else if(e.touches.length === 2){
      avatarCropState.dragging = false;
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      avatarCropState.pinchDist = Math.hypot(dx, dy);
    }
  }, { passive: true });

  stage.addEventListener('touchmove', (e)=>{
    if(e.touches.length === 1 && avatarCropState.dragging){
      e.preventDefault();
      avatarCropState.offsetX += (e.touches[0].clientX - avatarCropState.lastX);
      avatarCropState.offsetY += (e.touches[0].clientY - avatarCropState.lastY);
      avatarCropState.lastX = e.touches[0].clientX;
      avatarCropState.lastY = e.touches[0].clientY;
      drawAvatarCropCanvas();
    }else if(e.touches.length === 2 && avatarCropState.pinchDist > 0){
      e.preventDefault();
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const newDist = Math.hypot(dx, dy);
      const ratio = newDist / avatarCropState.pinchDist;
      avatarCropState.pinchDist = newDist;
      avatarCropState.zoom = Math.max(1, Math.min(3.5, avatarCropState.zoom * ratio));
      zoomSlider.value = avatarCropState.zoom.toFixed(2);
      drawAvatarCropCanvas();
    }
  }, { passive: false });

  stage.addEventListener('touchend', ()=>{
    avatarCropState.dragging = false;
    avatarCropState.pinchDist = 0;
  }, { passive: true });
}

function recalcAvatarBaseScale(){
  if(!avatarCropState.img) return;
  const size = 260;
  const rot90 = (avatarCropState.rotation % 180) !== 0;
  const iw = rot90 ? avatarCropState.img.height : avatarCropState.img.width;
  const ih = rot90 ? avatarCropState.img.width : avatarCropState.img.height;
  avatarCropState.baseScale = Math.max(size / iw, size / ih);
}

window.stepAvatarZoom = (delta) => {
  const slider = document.getElementById('avatar-crop-zoom');
  avatarCropState.zoom = Math.max(1, Math.min(3.5, avatarCropState.zoom + delta));
  if(slider) slider.value = avatarCropState.zoom.toFixed(2);
  drawAvatarCropCanvas();
};

window.rotateAvatarCrop = () => {
  avatarCropState.rotation = (avatarCropState.rotation + 90) % 360;
  recalcAvatarBaseScale();
  drawAvatarCropCanvas();
};

window.resetAvatarCrop = () => {
  avatarCropState.zoom = 1;
  avatarCropState.offsetX = 0;
  avatarCropState.offsetY = 0;
  avatarCropState.rotation = 0;
  recalcAvatarBaseScale();
  const slider = document.getElementById('avatar-crop-zoom');
  if(slider) slider.value = '1';
  drawAvatarCropCanvas();
};

window.closeAvatarCropper = () => {
  document.getElementById('avatar-crop-modal').classList.add('hidden');
  document.getElementById('avatarUpload').value = '';
  avatarCropState.img = null;
};

window.uploadNewAvatar = () => {
  const file = document.getElementById("avatarUpload").files[0];
  if(!file || !file.type.startsWith('image/')) return;
  initAvatarCropEvents();
  const reader = new FileReader();
  reader.onload = (ev) => {
    const img = new Image();
    img.onload = () => {
      avatarCropState.img = img;
      avatarCropState.zoom = 1;
      avatarCropState.offsetX = 0;
      avatarCropState.offsetY = 0;
      avatarCropState.rotation = 0;
      recalcAvatarBaseScale();
      const slider = document.getElementById('avatar-crop-zoom');
      if(slider) slider.value = '1';
      document.getElementById('avatar-crop-modal').classList.remove('hidden');
      drawAvatarCropCanvas();
    };
    img.onerror = () => showToast('Could not read image.');
    img.src = ev.target.result;
  };
  reader.readAsDataURL(file);
};

window.confirmAvatarCrop = async () => {
  if(!avatarCropState.img || !currentUser) return;
  const outSize = 512;
  const ratio = outSize / 260;
  const outCanvas = document.createElement('canvas');
  outCanvas.width = outSize;
  outCanvas.height = outSize;
  const ctx = outCanvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, outSize, outSize);

  const scale = avatarCropState.baseScale * avatarCropState.zoom * ratio;
  ctx.save();
  ctx.translate(outSize / 2 + avatarCropState.offsetX * ratio, outSize / 2 + avatarCropState.offsetY * ratio);
  ctx.rotate((avatarCropState.rotation * Math.PI) / 180);
  ctx.scale(scale, scale);
  ctx.drawImage(avatarCropState.img, -avatarCropState.img.width / 2, -avatarCropState.img.height / 2);
  ctx.restore();

  const uid = currentUser.uid;
  document.getElementById('avatar-crop-modal').classList.add('hidden');
  document.getElementById("avatarUpload").value = "";
  avatarCropState.img = null;

  const job = vbCreateUploadJob({
    label: 'Updating Profile Photo...',
    sub: 'Uploading in background...',
    icon: 'fa-user-circle'
  });

  (async ()=>{
    try{
      const croppedFile = await new Promise((res, rej) => {
        outCanvas.toBlob(b => b ? res(new File([b], 'avatar.jpg', {type:'image/jpeg'})) : rej(new Error('Crop failed')), 'image/jpeg', 0.78);
      });
      if(job.thumbEl){
        const u = URL.createObjectURL(croppedFile);
        job.revokeUrl = u;
        job.thumbEl.innerHTML = `<img src="${u}" alt="">`;
      }
      const data = await uploadWithProgress(croppedFile, "postStory", (pct)=>{
        job.setProgress(Math.min(95, pct), 'Updating Profile Photo...', formatFileSize(croppedFile.size));
      }, (xhr) => job.setXhr(xhr));
      if(job.cancelled) return;
      const finalAvatarUrl = optimizeCloudinaryUrl(data.secure_url, 'avatar');
      await setDoc(doc(db, "users", uid), { avatar: finalAvatarUrl }, { merge: true });
      const myUser = allUsers.find(u => u.uid === uid);
      if(myUser) myUser.avatar = finalAvatarUrl;
      const avEl = document.getElementById("profile-page-avatar");
      if(avEl) avEl.src = finalAvatarUrl;
      const cAvatar = document.getElementById("my-comment-avatar");
      if(cAvatar) cAvatar.src = finalAvatarUrl;
      job.complete('Profile Photo Updated!', 'Looks great!');
      showToast("Profile Photo Updated!");
    }catch(e){
      if(job.cancelled || e?.isCancelled) return;
      console.error(e);
      job.fail('Avatar update failed', 'Check internet connection');
      showToast("Failed to update avatar.");
    }
  })();
};

// ==========================================
// SHARE
// ==========================================
window.openShareModal = (mediaId,type='post') => {
  postToShare=mediaId;
  shareMediaType=type;
  document.getElementById('shareSearchInput').value='';
  renderShareList();
  document.getElementById('share-modal').classList.remove('hidden');
};

window.renderShareList = () => {
  const q=document.getElementById("shareSearchInput").value.toLowerCase();
  const l=document.getElementById("share-users-list");
  l.innerHTML='';
  const recentChatIds=JSON.parse(localStorage.getItem('golpo_recent_chats_'+(currentUser?.uid||''))||'[]');
  let f=allUsers.filter(u=>u.uid!==currentUser.uid&&recentChatIds.includes(u.uid)&&!isUserBlockedLocally(u.uid)&&!(u.blockedUsers||[]).includes(currentUser.uid));
  if(q) f=f.filter(u=>(u.name||'').toLowerCase().includes(q));
  f.forEach(u=>{
    const d=document.createElement('div');
    d.className='share-user-item';
    d.innerHTML=`<div class="share-user-info"><img src="${vbSafeUrl(u.avatar,'https://picsum.photos/100')}"> <span style="font-weight:500;">${vbEsc(u.name)}</span></div><button class="send-btn" id="send-btn-${vbEsc(u.uid)}" onclick="sendSharedPost('${vbEsc(u.uid||u.id)}')">Send</button>`;
    l.appendChild(d);
  });
};

window.sendSharedPost = async (tUid) => {
  if(!postToShare) return;
  const b=document.getElementById(`send-btn-${tUid}`);
  if(b){ b.innerText="Sent"; b.classList.add("sent"); b.disabled=true; }
  const cId=currentUser.uid<tUid?currentUser.uid+'_'+tUid:tUid+'_'+currentUser.uid;
  try{
    await addDoc(collection(db,`chats/${cId}/messages`),{sender:currentUser.uid,postId:postToShare,mediaType:shareMediaType,timestamp:Date.now()});
    const k='golpo_recent_chats_'+currentUser.uid;const recent=JSON.parse(localStorage.getItem(k)||'[]');if(!recent.includes(tUid))recent.unshift(tUid);localStorage.setItem(k,JSON.stringify(recent));
    if(b){b.innerText='Sent';b.classList.add('sent');b.disabled=true;}
    showToast('Shared successfully');
  }catch(e){if(b){b.innerText='Send';b.disabled=false;}showToast('Could not share. Check your connection and permissions.');}
};

// ==========================================
// MESSAGES & CHAT
// ==========================================
const getChatId=(u1,u2)=>u1<u2?u1+'_'+u2:u2+'_'+u1;

window.renderMessagesList = () => {
  const l=document.getElementById('messages-user-list');
  l.innerHTML='';
  const q=(document.getElementById("messageSearch")?document.getElementById("messageSearch").value.toLowerCase():'');
  const recentChatIds=JSON.parse(localStorage.getItem('golpo_recent_chats_'+(currentUser?.uid||''))||'[]');
  let f=allUsers.filter(u=>u.uid!==currentUser.uid&&recentChatIds.includes(u.uid)&&!isUserBlockedLocally(u.uid)&&!(u.blockedUsers||[]).includes(currentUser.uid));
  if(q) f=f.filter(u=>(u.name||'').toLowerCase().includes(q));
  f.forEach(u=>{
    const d=document.createElement('div');
    d.className='list-item';
    d.onclick=()=>openChat(u.uid);
    d.innerHTML=`<img src="${vbSafeUrl(u.avatar,'https://picsum.photos/100')}"> <div class="list-item-content"><strong>${vbEsc(u.name)}</strong><span>Tap to chat</span></div>`;
    l.appendChild(d);
  });
};

window.searchMessageUsers = () => renderMessagesList();

window.openChat = async (uid) => {
  if(!uid||uid===currentUser?.uid)return;
  if(await isBlockedEitherWay(uid)){showToast('Chat unavailable due to block settings.');return;}
  actChatU=uid; window.actChatU=uid;
  try{const k='golpo_recent_chats_'+currentUser.uid;const recent=JSON.parse(localStorage.getItem(k)||'[]');if(!recent.includes(uid)){recent.unshift(uid);localStorage.setItem(k,JSON.stringify(recent));}}catch(e){}
  const u=allUsers.find(usr=>usr.uid===uid);
  document.getElementById('chat-user-name').innerText=u.name;
  document.getElementById('chat-user-avatar').src=u.avatar;
  navigateTo('chat');
  if(chatUnsub) chatUnsub();
  const cId=getChatId(currentUser.uid,uid);
  chatUnsub=onSnapshot(query(collection(db,`chats/${cId}/messages`),orderBy("timestamp","desc"),limit(60)),(snap)=>{
    const a=document.getElementById('chat-messages-area');
    a.innerHTML='';
    const orderedDocs = [...snap.docs].reverse();
    orderedDocs.forEach(doc=>{
      const m={id:doc.id,...doc.data()};
      const isMe=m.sender===currentUser.uid;
      const d=document.createElement('div');
      d.className=`chat-bubble ${isMe?'sent':'received'}`;
      if(m.postId){
        let p=allPosts.find(pt=>pt.id===m.postId);
        if(!p && window.allReelsGlobal) p=window.allReelsGlobal.find(pt=>pt.id===m.postId);
        if(p){
          let isVideo=isVideoMediaUrl(p.mediaUrl);
          d.innerHTML=`<div style="font-size:12px;margin-bottom:6px;">Shared a ${m.mediaType||'post'}</div>
            <div class="chat-shared-post" onclick="closeModals(null);${m.mediaType==='reel'?`window.navigateTo('reels')`:`openPostViewer('${p.id}')`}">
            ${isVideo?`<video src="${p.mediaUrl}" muted style="width:100%;border-radius:12px;"></video>`:`<img src="${p.mediaUrl}" style="width:100%;border-radius:12px;">`}
            </div>`;
        }else{
          d.innerHTML='<i>Media unavailable</i>';
        }
      }else{
        const msgText=document.createElement('div');msgText.textContent=m.text||'';d.appendChild(msgText);
      }
      if(isMe){const del=document.createElement('button');del.type='button';del.textContent='Delete';del.style.cssText='display:block;margin-top:6px;border:0;background:transparent;color:#ef4444;font-size:11px;font-weight:700;cursor:pointer;';del.onclick=(ev)=>{ev.stopPropagation();window.deleteChatMessage(m.id,actChatU);};d.appendChild(del);}
      a.appendChild(d);
    });
    a.scrollTop=a.scrollHeight;
  });
};

window.deleteChatMessage=async(messageId,otherUid)=>{
  if(!auth.currentUser||!messageId||!otherUid)return;
  try{const cId=getChatId(auth.currentUser.uid,otherUid);const mRef=doc(db,`chats/${cId}/messages`,messageId);const snap=await getDoc(mRef);if(!snap.exists()||snap.data().sender!==auth.currentUser.uid){showToast('You can only delete your own messages.');return;}await deleteDoc(mRef);showToast('Message deleted');}catch(e){showToast('Could not delete message');}
};

window.sendChatMessage = async () => {
  const i=document.getElementById('chat-input');
  const t=i.value.trim();
  if(!t||!actChatU) return;
  if(await isBlockedEitherWay(actChatU)){showToast('Message not sent: this user is blocked.');return;}
  const cId=getChatId(currentUser.uid,actChatU);
  await addDoc(collection(db,`chats/${cId}/messages`),{sender:currentUser.uid,text:t,timestamp:Date.now()});
  try{const k='golpo_recent_chats_'+currentUser.uid;const recent=JSON.parse(localStorage.getItem(k)||'[]');if(!recent.includes(actChatU))recent.unshift(actChatU);localStorage.setItem(k,JSON.stringify(recent));}catch(e){}
  i.value='';
};

// ==========================================
// STORY VIEWER (INSTANT AUDIO ON 1ST TAP + INSTANT LIKE + PAUSE/RESUME)
// ==========================================
let _storyTapTimer = null;
let _storyPaused = false;
let _storyDurationMs = 5000;
let _storyStartedAt = 0;
let _storyRemainingMs = 5000;

function _stopStoryAudioObj(){
  if(_storyAudioObj){
    try{ _storyAudioObj.pause(); _storyAudioObj.currentTime = 0; }catch(e){}
    _storyAudioObj = null;
  }
  const domAud = document.getElementById('current-story-audio');
  if(domAud){
    try{ domAud.pause(); domAud.currentTime = 0; }catch(e){}
  }
}

function _updateStoryAudioUI(isPlaying){
  const btn = document.getElementById('story-audio-btn');
  if(btn){
    btn.classList.toggle('playing', !!isPlaying);
    btn.innerHTML = isPlaying ? '<i class="fas fa-volume-up"></i>' : '<i class="fas fa-volume-mute"></i>';
  }
}

window.toggleStoryAudio = (ev) => {
  if(ev) ev.stopPropagation();
  const aud = _storyAudioObj || document.getElementById('current-story-audio');
  if(!aud) return;
  if(aud.paused){
    aud.muted = false;
    aud.volume = 1;
    window.vbStopAllMedia(aud, { keepMutedVideos: true });
    window._vbActiveJsAudio = aud;
    aud.play().then(()=>_updateStoryAudioUI(true)).catch(()=>_updateStoryAudioUI(false));
  }else{
    aud.pause();
    _updateStoryAudioUI(false);
  }
};

window.vbPauseStoryViewer = () => {
  _storyPaused = true;
  clearTimeout(stTime);
  const elapsed = Date.now() - _storyStartedAt;
  _storyRemainingMs = Math.max(800, _storyRemainingMs - elapsed);
  const fill = document.getElementById(`fill-${actStoryIdx}`);
  if(fill){
    const pct = Math.min(100, ((_storyDurationMs - _storyRemainingMs) / _storyDurationMs) * 100);
    fill.style.transition = 'none';
    fill.style.width = pct + '%';
  }
  const vid = document.getElementById('current-story-video');
  if(vid && !vid.paused){ try{ vid.pause(); }catch(e){} }
  const aud = _storyAudioObj || document.getElementById('current-story-audio');
  if(aud && !aud.paused){ try{ aud.pause(); }catch(e){} _updateStoryAudioUI(false); }
};

window.vbResumeStoryViewer = () => {
  if(document.getElementById('story-viewer')?.classList.contains('hidden')) return;
  _storyPaused = false;
  _storyStartedAt = Date.now();
  const vid = document.getElementById('current-story-video');
  const aud = _storyAudioObj || document.getElementById('current-story-audio');
  if(vid){ vid.play().catch(()=>{}); }
  if(aud){
    window.vbStopAllMedia(aud, { keepMutedVideos: true });
    window._vbActiveJsAudio = aud;
    aud.play().then(()=>_updateStoryAudioUI(true)).catch(()=>{});
  }
  const fill = document.getElementById(`fill-${actStoryIdx}`);
  if(fill){
    requestAnimationFrame(()=>{
      fill.style.transition = `width ${_storyRemainingMs}ms linear`;
      fill.style.width = '100%';
    });
  }
  clearTimeout(stTime);
  stTime = setTimeout(()=>{ if(!_storyPaused) window.nextStory(); }, _storyRemainingMs);
};

window.vbRefreshStoryBottomStats = () => {
  const s = actStArr && actStArr[actStoryIdx];
  if(!s) return;
  const likesArr = Array.isArray(s.likes) ? s.likes : [];
  const isL = !!(currentUser && likesArr.includes(currentUser.uid));
  const icon = document.getElementById('story-like-icon');
  if(icon){
    icon.className = isL ? 'fa-solid fa-heart liked' : 'fa-regular fa-heart';
    icon.style.color = isL ? '#ef4444' : '#fff';
  }
  const likeCnt = document.getElementById('story-like-count');
  if(likeCnt) likeCnt.textContent = likesArr.length > 0 ? String(likesArr.length) : '';
  const viewCnt = document.getElementById('story-views-count');
  if(viewCnt) viewCnt.textContent = `${s.viewers ? s.viewers.length : 0} Views`;
  const ownLikeCnt = document.getElementById('story-own-likes-count');
  if(ownLikeCnt) ownLikeCnt.textContent = `${likesArr.length} Likes`;
};

window.startStoryViewer = (uid,isSelf) => {
  window.vbStopAllMedia(null);
  _stopStoryAudioObj();
  actStoryU=uid;
  isMySt=isSelf;
  actStoryIdx=0;
  if(isSelf){
    actStArr=myActiveStories;
  }else{
    const ownerObj=allUsers.find(usr=>usr.uid===uid)||{};
    const cfList=Array.isArray(ownerObj.closeFriends)?ownerObj.closeFriends:[];
    actStArr=(groupedStories[uid]||[]).filter(s=>!s.closeFriendsOnly || cfList.includes(currentUser?.uid));
  }
  if(!actStArr||actStArr.length===0) return;
  // Show viewer FIRST so audio/video play() runs inside a visible container during the user's tap gesture!
  const viewerEl = document.getElementById('story-viewer');
  viewerEl.classList.remove('hidden');
  activeStoryUser=uid;
  window.activeStoryUser=uid;
  const reportBtn = document.getElementById('story-report-btn');
  if(reportBtn) reportBtn.style.display = isSelf ? 'none' : 'block';
  window.vbSyncNativeLayerLock();
  renderStoryMedia();
};

window.renderStoryMedia = () => {
  clearTimeout(stTime);
  clearTimeout(_storyTapTimer);
  _stopStoryAudioObj();
  _storyPaused = false;

  const s = actStArr && actStArr[actStoryIdx];
  if(!s){ window.closeStoryViewer(); return; }
  const u = allUsers.find(usr=>usr.uid===actStoryU) || {name:'User',avatar:'https://picsum.photos/100'};
  document.getElementById('viewer-user-name').innerHTML = `${vbEsc(u.name)}${s.closeFriendsOnly ? '<span class="vb-cf-pill"><i class="fa-solid fa-star"></i> Close Friends</span>' : ''}`;
  document.getElementById('viewer-user-avatar').src = u.avatar || 'https://picsum.photos/100';

  let optimizedUrl = s.mediaUrl || '';
  if(optimizedUrl.includes('cloudinary.com') && !/\/upload\/(f_auto|q_auto)/i.test(optimizedUrl)){
    optimizedUrl = optimizedUrl.replace('/upload/','/upload/q_auto:eco,f_auto/');
  }

  const mediaContainer = document.getElementById('story-media-container');
  const isVidStory = isVideoMediaUrl(s.mediaUrl);
  const hasMusic = !!(s.musicUrl && typeof s.musicUrl === 'string' && s.musicUrl.trim());
  const esc = str => String(str||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');

  const musicOverlayHtml = hasMusic ? `
    <div class="story-audio-pill" onclick="window.toggleStoryAudio(event)">
      <i class="fas fa-music" style="animation:spin 3s linear infinite;"></i>
      <span>${esc(s.musicName || 'Original Audio')}</span>
    </div>
    <button type="button" id="story-audio-btn" class="story-audio-toggle playing" onclick="window.toggleStoryAudio(event)" aria-label="Toggle story music">
      <i class="fas fa-volume-up"></i>
    </button>
  ` : '';

  mediaContainer.innerHTML = `
    ${musicOverlayHtml}
    ${isVidStory
      ? `<video id="current-story-video" src="${optimizedUrl}" autoplay playsinline webkit-playsinline ${hasMusic ? 'muted' : ''} style="max-width:100%;max-height:100vh;object-fit:contain;animation:storyFadeIn .25s ease-in-out;"></video>`
      : `<img id="current-story-img" src="${optimizedUrl}" style="animation:storyFadeIn .25s ease-in-out;">`}
    <div class="tap-zone left"></div><div class="tap-zone right"></div>
  `;

  // Start Story Audio synchronously inside user tap gesture (works for OWN story & OTHERS' story on 1st entry!)
  if(hasMusic){
    const aud = new Audio(s.musicUrl);
    aud.id = 'current-story-audio';
    aud.preload = 'auto';
    aud.loop = true;
    aud.muted = false;
    aud.volume = 1;
    _storyAudioObj = aud;
    window.vbStopAllMedia(aud, { keepMutedVideos: true });
    window._vbActiveJsAudio = aud;
    const playPromise = aud.play();
    if(playPromise !== undefined){
      playPromise.then(()=>{
        _updateStoryAudioUI(true);
      }).catch(()=>{
        _updateStoryAudioUI(false);
        // Retry once audio is ready or on next touch
        const retryPlay = () => {
          if(_storyAudioObj === aud && !_storyPaused && aud.paused){
            aud.play().then(()=>_updateStoryAudioUI(true)).catch(()=>{});
          }
        };
        aud.addEventListener('canplay', retryPlay, { once: true });
      });
    }
  }

  // Start Story Video explicitly
  const vid = document.getElementById('current-story-video');
  if(vid){
    if(!hasMusic) window.vbStopAllMedia(vid, { keepMutedVideos: false });
    vid.play().catch(()=>{
      vid.muted = true;
      vid.play().catch(()=>{});
    });
    if(window.vbVideoCache && optimizedUrl){
      setTimeout(()=>{ if(document.getElementById('current-story-video') === vid) window.vbVideoCache.warmCacheBackground(optimizedUrl); }, 900);
    }
  }

  // Clean Single-Tap vs Double-Tap handler (no accidental skip on double-tap!)
  let lastTap = 0;
  mediaContainer.onclick = (e) => {
    if(e.target.closest('.story-bottom-bar') || e.target.closest('.story-audio-pill') || e.target.closest('.story-audio-toggle') || e.target.closest('#story-report-btn') || e.target.closest('.close-story')) return;
    // If audio was blocked on auto-advance, unblocking it on tap
    if(_storyAudioObj && _storyAudioObj.paused && !_storyPaused){
      _storyAudioObj.play().then(()=>_updateStoryAudioUI(true)).catch(()=>{});
    }
    const now = Date.now();
    if(now - lastTap < 270){
      clearTimeout(_storyTapTimer);
      const latestStory = actStArr[actStoryIdx];
      const alreadyLiked = Array.isArray(latestStory?.likes) && latestStory.likes.includes(currentUser.uid);
      if(!alreadyLiked) window.toggleStoryLike(latestStory.id);
      const r = mediaContainer.getBoundingClientRect();
      const h = document.createElement('div');
      h.className = 'like-animation';
      h.innerHTML = `<svg width="80" height="80" viewBox="0 0 24 24" fill="#ef4444" xmlns="http://www.w3.org/2000/svg"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>`;
      h.style.left = (e.clientX - r.left) + 'px';
      h.style.top = (e.clientY - r.top) + 'px';
      mediaContainer.appendChild(h);
      setTimeout(()=>h.remove(), 650);
    }else{
      const clickX = e.clientX;
      _storyTapTimer = setTimeout(()=>{
        if(_storyPaused) return;
        if(clickX < window.innerWidth / 2) window.prevStory();
        else window.nextStory();
      }, 240);
    }
    lastTap = now;
  };

  viewedStories[s.id] = true;
  if(!isMySt && s.id){
    if(!s.viewers) s.viewers = [];
    if(!s.viewers.includes(currentUser.uid)){
      s.viewers.push(currentUser.uid);
      updateDoc(doc(db,"stories",s.id),{viewers:arrayUnion(currentUser.uid)}).catch(()=>{});
    }
  }

  const likesArr = Array.isArray(s.likes) ? s.likes : [];
  const isL = !!(currentUser && likesArr.includes(currentUser.uid));
  const b = document.getElementById('story-bottom-bar');
  if(isMySt){
    b.innerHTML = `
      <div style="display:flex;align-items:center;gap:14px;color:#fff;flex-wrap:wrap;">
        <div style="display:flex;align-items:center;gap:6px;cursor:pointer;" onclick="openStoryAnalytics('${s.id}')">
          <i class="fa-regular fa-eye" style="font-size:19px;"></i>
          <span id="story-views-count" style="font-size:13px;font-weight:600;">${s.viewers?s.viewers.length:0} Views</span>
        </div>
        <div style="display:flex;align-items:center;gap:5px;">
          <i class="fa-solid fa-heart" style="font-size:17px;color:#ef4444;"></i>
          <span id="story-own-likes-count" style="font-size:13px;font-weight:600;">${likesArr.length} Likes</span>
        </div>
      </div>
      <div style="display:flex;align-items:center;gap:12px;">
        <button type="button" onclick="event.stopPropagation();window.vbOpenAddHighlight('${s.id}')" style="background:rgba(246,220,122,.22);border:1px solid rgba(246,220,122,.6);color:#f8e391;border-radius:999px;padding:6px 12px;font-size:11.5px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:5px;"><i class="fa-solid fa-heart-circle-plus"></i> Highlight</button>
        <i class="fa-regular fa-trash-can" style="color:#fff;font-size:20px;cursor:pointer;" onclick="askDeleteStory('${s.id}')"></i>
      </div>
    `;
  }else{
    b.innerHTML = `
      <input type="text" id="vb-story-reply-input" class="story-reply-input" placeholder="Reply..." onfocus="window.vbPauseStoryViewer()" onblur="window.vbResumeStoryViewer()" onkeypress="handleStoryReply(event,'${s.id}')">
      <button type="button" class="vb-story-send-btn" onclick="event.stopPropagation();window.vbSendStoryReplyClick('${s.id}')" aria-label="Send reply"><i class="fa-solid fa-paper-plane"></i></button>
      <button type="button" id="story-like-btn" class="story-like-btn" onclick="event.stopPropagation();window.toggleStoryLike('${s.id}')" aria-label="Like story">
        <i id="story-like-icon" class="${isL?'fa-solid liked':'fa-regular'} fa-heart" style="color:${isL?'#ef4444':'#fff'};"></i>
        <span id="story-like-count" class="story-like-count">${likesArr.length > 0 ? likesArr.length : ''}</span>
      </button>
    `;
  }

  const pC = document.getElementById('story-progress-container');
  pC.innerHTML = '';
  for(let i=0; i<actStArr.length; i++){
    pC.innerHTML += `<div class="story-progress-bar"><div class="story-progress-fill" id="fill-${i}" style="width:${i<actStoryIdx?'100%':'0%'};"></div></div>`;
  }

  _storyDurationMs = (isVidStory || hasMusic) ? 15000 : 5000;
  _storyRemainingMs = _storyDurationMs;
  _storyStartedAt = Date.now();

  setTimeout(()=>{
    const fill = document.getElementById(`fill-${actStoryIdx}`);
    if(fill && !_storyPaused){
      fill.style.transition = `width ${_storyDurationMs}ms linear`;
      fill.style.width = '100%';
    }
  }, 50);

  if(vid){
    vid.onloadedmetadata = () => {
      if(vid.duration && isFinite(vid.duration) && vid.duration > 1 && vid.duration < 30){
        _storyDurationMs = Math.round(vid.duration * 1000);
        _storyRemainingMs = _storyDurationMs;
        _storyStartedAt = Date.now();
        const fill = document.getElementById(`fill-${actStoryIdx}`);
        if(fill && !_storyPaused){
          fill.style.transition = 'none';
          fill.style.width = '0%';
          requestAnimationFrame(()=>{
            fill.style.transition = `width ${_storyDurationMs}ms linear`;
            fill.style.width = '100%';
          });
        }
        clearTimeout(stTime);
        stTime = setTimeout(()=>{ if(!_storyPaused) window.nextStory(); }, _storyDurationMs + 300);
      }
    };
    vid.onended = () => { if(!_storyPaused) window.nextStory(); };
    stTime = setTimeout(()=>{ if(!_storyPaused) window.nextStory(); }, _storyDurationMs);
  }else{
    stTime = setTimeout(()=>{ if(!_storyPaused) window.nextStory(); }, _storyDurationMs);
  }
};

window.nextStory = () => {
  clearTimeout(stTime);
  clearTimeout(_storyTapTimer);
  if(actStoryIdx < actStArr.length - 1){
    actStoryIdx++;
    renderStoryMedia();
  }else{
    if(!isMySt){
      const sortedUsers = Object.keys(groupedStories);
      const currentIdx = sortedUsers.indexOf(actStoryU);
      if(currentIdx !== -1 && currentIdx < sortedUsers.length - 1){
        for(let i=currentIdx+1; i<sortedUsers.length; i++){
          const nextUser = sortedUsers[i];
          const hasUnviewed = groupedStories[nextUser].some(s=>!hasViewedStory(s.id));
          if(hasUnviewed){ startStoryViewer(nextUser,false); return; }
        }
      }
    }
    window.closeStoryViewer();
    renderStoryBar();
  }
};

window.prevStory = () => {
  clearTimeout(stTime);
  clearTimeout(_storyTapTimer);
  if(actStoryIdx > 0){ actStoryIdx--; renderStoryMedia(); }
  else renderStoryMedia();
};

window.vbGetCurrentStoryObj = () => (actStArr && actStArr[actStoryIdx]) ? actStArr[actStoryIdx] : null;
window.vbOpenHighlightStories = (uid, storiesArr) => { window.vbStopAllMedia(null); _stopStoryAudioObj(); actStoryU=uid; isMySt=(uid===currentUser?.uid); actStoryIdx=0; actStArr=storiesArr; if(!actStArr||!actStArr.length) return; document.getElementById('story-viewer').classList.remove('hidden'); activeStoryUser=uid; window.activeStoryUser=uid; const rb=document.getElementById('story-report-btn'); if(rb) rb.style.display=isMySt?'none':'block'; window.vbSyncNativeLayerLock(); renderStoryMedia(); };
window.closeStoryViewer = () => {
  clearTimeout(stTime);
  clearTimeout(_storyTapTimer);
  _storyPaused = false;
  _stopStoryAudioObj();
  window.vbStopAllMedia(null);
  document.getElementById('story-viewer').classList.add('hidden');
  document.getElementById('story-media-container').innerHTML = '';
  window.vbSyncNativeLayerLock();
  renderStoryBar();
};

const storyViewerObj=document.getElementById('story-viewer');
storyViewerObj.addEventListener('touchstart',(e)=>touchstartX=e.changedTouches[0].screenX,{passive:true});
storyViewerObj.addEventListener('touchend',(e)=>{
  if(_storyPaused) return;
  touchendX=e.changedTouches[0].screenX;
  if(touchendX<touchstartX-60) window.nextStory();
  if(touchendX>touchstartX+60) window.prevStory();
},{passive:true});

// INSTANT Optimistic Story Like (Updates UI immediately on tap + syncs to Firestore)
window.toggleStoryLike = async (id) => {
  if(!currentUser || !id) return;
  // Locate live story object across all active collections
  let storyObj = (actStArr || []).find(x => x.id === id)
    || (myActiveStories || []).find(x => x.id === id);
  if(!storyObj){
    for(const k of Object.keys(groupedStories)){
      const found = groupedStories[k].find(x => x.id === id);
      if(found){ storyObj = found; break; }
    }
  }
  if(storyObj && !Array.isArray(storyObj.likes)) storyObj.likes = [];
  const wasLiked = !!(storyObj && storyObj.likes.includes(currentUser.uid));
  const nowLiked = !wasLiked;

  // 1. Update local state immediately
  if(storyObj){
    if(nowLiked){
      if(!storyObj.likes.includes(currentUser.uid)) storyObj.likes.push(currentUser.uid);
    }else{
      storyObj.likes = storyObj.likes.filter(u => u !== currentUser.uid);
    }
  }

  // 2. Update heart icon & count immediately with spring pop
  const btn = document.getElementById('story-like-btn');
  const icon = document.getElementById('story-like-icon');
  const cntEl = document.getElementById('story-like-count');
  if(icon){
    icon.className = nowLiked ? 'fa-solid fa-heart liked' : 'fa-regular fa-heart';
    icon.style.color = nowLiked ? '#ef4444' : '#fff';
  }
  if(btn){
    btn.classList.remove('pop');
    void btn.offsetWidth;
    btn.classList.add('pop');
    setTimeout(()=>btn.classList.remove('pop'), 180);
  }
  if(cntEl && storyObj){
    cntEl.textContent = storyObj.likes.length > 0 ? String(storyObj.likes.length) : '';
  }

  // 3. Persist to Firestore (revert only on failure)
  try{
    if(nowLiked){
      await updateDoc(doc(db,"stories",id),{likes:arrayUnion(currentUser.uid)});
    }else{
      await updateDoc(doc(db,"stories",id),{likes:arrayRemove(currentUser.uid)});
    }
  }catch(e){
    console.error('Story like failed:', e);
    if(storyObj){
      if(wasLiked){
        if(!storyObj.likes.includes(currentUser.uid)) storyObj.likes.push(currentUser.uid);
      }else{
        storyObj.likes = storyObj.likes.filter(u => u !== currentUser.uid);
      }
      window.vbRefreshStoryBottomStats();
    }
    showToast('Could not update like. Check connection.');
  }
};

window.handleStoryReply = async (e,id) => {
  if(e.key==='Enter'){
    const t=e.target.value.trim();
    if(t){
      const cId=getChatId(currentUser.uid,actStoryU);
      await addDoc(collection(db,`chats/${cId}/messages`),{sender:currentUser.uid,text:`[Story Reply]: ${t}`,timestamp:Date.now()});
      e.target.value='';
      e.target.blur();
      showToast("Sent in DM!");
    }
  }
};

window.openStoryAnalytics = (id) => {
  window.vbPauseStoryViewer();
  const s=myActiveStories.find(st=>st.id===id);
  const l=document.getElementById('viewers-list');
  l.innerHTML='';
  if(s && s.viewers && s.viewers.length>0){
    s.viewers.forEach(uid=>{
      const u=allUsers.find(usr=>usr.uid===uid)||{name:'User',avatar:'https://picsum.photos/100'};
      l.innerHTML+=`<div class="viewer-item" onclick="closeStoryViewersModal();window.closeStoryViewer();viewProfile('${vbEsc(uid)}')"><img src="${vbSafeUrl(u.avatar,'https://picsum.photos/100')}"><span style="font-weight:500;">${vbEsc(u.name)}</span></div>`;
    });
  }else{
    l.innerHTML='<p style="text-align:center;color:#8892a6;">No views yet.</p>';
  }
  document.getElementById('story-viewers-modal').classList.remove('hidden');
  window.vbSyncNativeLayerLock();
};

window.closeStoryViewersModal = () => {
  document.getElementById('story-viewers-modal').classList.add('hidden');
  window.vbSyncNativeLayerLock();
  if(!document.getElementById('story-viewer')?.classList.contains('hidden')){
    window.vbResumeStoryViewer();
  }
};

// ==========================================
// ADMIN PANEL
// ==========================================
window.showAdminSection = (sec) => {
  document.querySelectorAll('.admin-sec').forEach(el=>el.style.display='none');
  document.querySelectorAll('#admin-panel-page .action-btn').forEach(btn=>btn.classList.remove('primary'));
  const secEl = document.getElementById('admin-sec-'+sec);
  const btnEl = document.getElementById('btn-admin-'+sec);
  if(secEl) secEl.style.display='block';
  if(btnEl) btnEl.classList.add('primary');
  if(sec==='reports') loadAdminReports();
  if(sec==='content') adminLoadContent('posts');
  if(sec==='shutdown' && typeof window.vbRenderAdminShutdownPanel === 'function') window.vbRenderAdminShutdownPanel();
};

// ==========================================
// UNIVERSAL PHOTO & PROMOTION CROPPER
// ==========================================
const photoCropState = {
  img: null,
  rawFile: null,
  ratio: '16:9',
  stageW: 280,
  stageH: 158,
  outW: 1080,
  outH: 608,
  zoom: 1,
  baseScale: 1,
  offsetX: 0,
  offsetY: 0,
  rotation: 0,
  dragging: false,
  lastX: 0,
  lastY: 0,
  pinchDist: 0,
  initialized: false,
  onConfirm: null
};

const PHOTO_CROP_RATIOS = {
  '16:9': { w: 280, h: 158, outW: 1080, outH: 608 },
  '4:3':  { w: 280, h: 210, outW: 1080, outH: 810 },
  '1:1':  { w: 250, h: 250, outW: 1080, outH: 1080 },
  '4:5':  { w: 216, h: 270, outW: 960,  outH: 1200 }
};

function recalcPhotoCropBaseScale(){
  if(!photoCropState.img) return;
  const rot90 = (photoCropState.rotation % 180) !== 0;
  const iw = rot90 ? photoCropState.img.height : photoCropState.img.width;
  const ih = rot90 ? photoCropState.img.width : photoCropState.img.height;
  photoCropState.baseScale = Math.max(photoCropState.stageW / iw, photoCropState.stageH / ih);
}

function clampPhotoCropOffset(){
  if(!photoCropState.img) return;
  const rot90 = (photoCropState.rotation % 180) !== 0;
  const iw = rot90 ? photoCropState.img.height : photoCropState.img.width;
  const ih = rot90 ? photoCropState.img.width : photoCropState.img.height;
  const scale = photoCropState.baseScale * photoCropState.zoom;
  const maxX = Math.max(0, (iw * scale - photoCropState.stageW) / 2);
  const maxY = Math.max(0, (ih * scale - photoCropState.stageH) / 2);
  photoCropState.offsetX = Math.max(-maxX, Math.min(maxX, photoCropState.offsetX));
  photoCropState.offsetY = Math.max(-maxY, Math.min(maxY, photoCropState.offsetY));
}

function drawPhotoCropCanvas(){
  const canvas = document.getElementById('photo-crop-canvas');
  if(!canvas || !photoCropState.img) return;
  const ctx = canvas.getContext('2d');
  const w = canvas.width, h = canvas.height;
  clampPhotoCropOffset();
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#0e0b06';
  ctx.fillRect(0, 0, w, h);

  const scale = photoCropState.baseScale * photoCropState.zoom;
  ctx.save();
  ctx.translate(w / 2 + photoCropState.offsetX, h / 2 + photoCropState.offsetY);
  ctx.rotate((photoCropState.rotation * Math.PI) / 180);
  ctx.scale(scale, scale);
  ctx.drawImage(photoCropState.img, -photoCropState.img.width / 2, -photoCropState.img.height / 2);
  ctx.restore();

  // Rule-of-thirds gold guides
  ctx.save();
  ctx.strokeStyle = 'rgba(246, 220, 122, 0.30)';
  ctx.lineWidth = 1;
  [w / 3, (w * 2) / 3].forEach(x => { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); });
  [h / 3, (h * 2) / 3].forEach(y => { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); });
  ctx.strokeStyle = '#f6dc7a';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(1.5, 1.5, w - 3, h - 3);
  ctx.restore();
}

function initPhotoCropEvents(){
  if(photoCropState.initialized) return;
  const stage = document.getElementById('photo-crop-stage');
  const slider = document.getElementById('photo-crop-zoom');
  if(!stage || !slider) return;
  photoCropState.initialized = true;

  slider.addEventListener('input', ()=>{
    photoCropState.zoom = parseFloat(slider.value) || 1;
    drawPhotoCropCanvas();
  });

  stage.addEventListener('mousedown', (e)=>{
    photoCropState.dragging = true;
    photoCropState.lastX = e.clientX;
    photoCropState.lastY = e.clientY;
  });
  window.addEventListener('mousemove', (e)=>{
    if(!photoCropState.dragging) return;
    photoCropState.offsetX += (e.clientX - photoCropState.lastX);
    photoCropState.offsetY += (e.clientY - photoCropState.lastY);
    photoCropState.lastX = e.clientX;
    photoCropState.lastY = e.clientY;
    drawPhotoCropCanvas();
  });
  window.addEventListener('mouseup', ()=>{ photoCropState.dragging = false; });

  stage.addEventListener('touchstart', (e)=>{
    if(e.touches.length === 1){
      photoCropState.dragging = true;
      photoCropState.lastX = e.touches[0].clientX;
      photoCropState.lastY = e.touches[0].clientY;
    }else if(e.touches.length === 2){
      photoCropState.dragging = false;
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      photoCropState.pinchDist = Math.hypot(dx, dy);
    }
  }, { passive: true });

  stage.addEventListener('touchmove', (e)=>{
    if(e.touches.length === 1 && photoCropState.dragging){
      e.preventDefault();
      photoCropState.offsetX += (e.touches[0].clientX - photoCropState.lastX);
      photoCropState.offsetY += (e.touches[0].clientY - photoCropState.lastY);
      photoCropState.lastX = e.touches[0].clientX;
      photoCropState.lastY = e.touches[0].clientY;
      drawPhotoCropCanvas();
    }else if(e.touches.length === 2 && photoCropState.pinchDist > 0){
      e.preventDefault();
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const newDist = Math.hypot(dx, dy);
      const ratio = newDist / photoCropState.pinchDist;
      photoCropState.pinchDist = newDist;
      photoCropState.zoom = Math.max(1, Math.min(3.5, photoCropState.zoom * ratio));
      slider.value = photoCropState.zoom.toFixed(2);
      drawPhotoCropCanvas();
    }
  }, { passive: false });

  stage.addEventListener('touchend', ()=>{
    photoCropState.dragging = false;
    photoCropState.pinchDist = 0;
  }, { passive: true });
}

window.setPhotoCropRatio = (ratioKey, btnEl) => {
  const cfg = PHOTO_CROP_RATIOS[ratioKey] || PHOTO_CROP_RATIOS['16:9'];
  photoCropState.ratio = ratioKey;
  photoCropState.stageW = cfg.w;
  photoCropState.stageH = cfg.h;
  photoCropState.outW = cfg.outW;
  photoCropState.outH = cfg.outH;
  const stage = document.getElementById('photo-crop-stage');
  const canvas = document.getElementById('photo-crop-canvas');
  if(stage){ stage.style.width = cfg.w + 'px'; stage.style.height = cfg.h + 'px'; }
  if(canvas){ canvas.width = cfg.w; canvas.height = cfg.h; }
  document.querySelectorAll('#photo-crop-ratios .crop-ratio-btn').forEach(b=>b.classList.toggle('active', b.dataset.ratio === ratioKey));
  photoCropState.zoom = 1;
  photoCropState.offsetX = 0;
  photoCropState.offsetY = 0;
  const slider = document.getElementById('photo-crop-zoom');
  if(slider) slider.value = '1';
  recalcPhotoCropBaseScale();
  drawPhotoCropCanvas();
};

window.stepPhotoCropZoom = (delta) => {
  const slider = document.getElementById('photo-crop-zoom');
  photoCropState.zoom = Math.max(1, Math.min(3.5, photoCropState.zoom + delta));
  if(slider) slider.value = photoCropState.zoom.toFixed(2);
  drawPhotoCropCanvas();
};

window.rotatePhotoCrop = () => {
  photoCropState.rotation = (photoCropState.rotation + 90) % 360;
  recalcPhotoCropBaseScale();
  drawPhotoCropCanvas();
};

window.resetPhotoCrop = () => {
  photoCropState.zoom = 1;
  photoCropState.offsetX = 0;
  photoCropState.offsetY = 0;
  photoCropState.rotation = 0;
  const slider = document.getElementById('photo-crop-zoom');
  if(slider) slider.value = '1';
  recalcPhotoCropBaseScale();
  drawPhotoCropCanvas();
};

window.closePhotoCropper = () => {
  document.getElementById('photo-crop-modal').classList.add('hidden');
};

window.openUniversalPhotoCropper = (file, defaultRatio, titleHtml, onConfirm) => {
  if(!file || !file.type.startsWith('image/')) return;
  initPhotoCropEvents();
  const reader = new FileReader();
  reader.onload = (ev) => {
    const img = new Image();
    img.onload = () => {
      photoCropState.img = img;
      photoCropState.rawFile = file;
      photoCropState.rotation = 0;
      photoCropState.onConfirm = onConfirm;
      const tEl = document.getElementById('photo-crop-title');
      if(tEl) tEl.innerHTML = titleHtml || '<i class="fa-solid fa-crop-simple" style="color:#c59b27;margin-right:6px;"></i> Crop Photo';
      window.setPhotoCropRatio(defaultRatio || '16:9');
      document.getElementById('photo-crop-modal').classList.remove('hidden');
    };
    img.onerror = () => showToast('Could not read image.');
    img.src = ev.target.result;
  };
  reader.readAsDataURL(file);
};

window.confirmPhotoCrop = async () => {
  if(!photoCropState.img) return;
  const outW = photoCropState.outW, outH = photoCropState.outH;
  const ratioX = outW / photoCropState.stageW;
  const ratioY = outH / photoCropState.stageH;
  const ratio = (ratioX + ratioY) / 2;
  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const ctx = outCanvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#0e0b06';
  ctx.fillRect(0, 0, outW, outH);

  const scale = photoCropState.baseScale * photoCropState.zoom * ratio;
  ctx.save();
  ctx.translate(outW / 2 + photoCropState.offsetX * ratioX, outH / 2 + photoCropState.offsetY * ratioY);
  ctx.rotate((photoCropState.rotation * Math.PI) / 180);
  ctx.scale(scale, scale);
  ctx.drawImage(photoCropState.img, -photoCropState.img.width / 2, -photoCropState.img.height / 2);
  ctx.restore();

  const origName = (photoCropState.rawFile?.name || 'photo.jpg').replace(/\.[^/.]+$/, '') + '_cropped.jpg';
  outCanvas.toBlob((blob)=>{
    if(!blob) return showToast('Crop failed.');
    const croppedFile = new File([blob], origName, { type: 'image/jpeg' });
    const previewDataUrl = URL.createObjectURL(croppedFile);
    document.getElementById('photo-crop-modal').classList.add('hidden');
    if(typeof photoCropState.onConfirm === 'function'){
      photoCropState.onConfirm(croppedFile, previewDataUrl);
    }
  }, 'image/jpeg', 0.78);
};

// Post / Story photo crop trigger from Preview Modal
window.openPostPhotoCropper = () => {
  if(!selFile || !selFile.type.startsWith('image/')) return;
  const defaultRatio = window.upType === 'story' ? '4:5' : '1:1';
  window.openUniversalPhotoCropper(selFile, defaultRatio, '<i class="fa-solid fa-crop-simple" style="color:#c59b27;margin-right:6px;"></i> Crop Photo', (croppedFile, previewUrl)=>{
    selFile = croppedFile;
    const imgEl = document.getElementById('preview-media-img');
    if(imgEl) imgEl.src = previewUrl;
    showToast('✅ Photo cropped!');
  });
};

// Admin Promotion image crop state & triggers
window._vbRawAdFile = null;
window._vbCroppedAdFile = null;
window.vbHandleAdImagePick = (input) => {
  const file = input.files && input.files[0];
  if(!file || !file.type.startsWith('image/')) return;
  window._vbRawAdFile = file;
  window._vbCroppedAdFile = file;
  window.openUniversalPhotoCropper(file, '16:9', '<i class="fa-solid fa-crop-simple" style="color:#c59b27;margin-right:6px;"></i> Crop Promotion Banner', (croppedFile, previewUrl)=>{
    window._vbCroppedAdFile = croppedFile;
    const box = document.getElementById('vb-ad-crop-preview-box');
    const img = document.getElementById('vb-ad-crop-preview-img');
    if(img) img.src = previewUrl;
    if(box) box.style.display = 'block';
    showToast('✅ Promotion image cropped!');
  });
};
window.vbRecropAdImage = () => {
  const file = window._vbRawAdFile || (document.getElementById('vb-ad-image')?.files?.[0]);
  if(!file) return showToast('Select an image first.');
  window.openUniversalPhotoCropper(file, '16:9', '<i class="fa-solid fa-crop-simple" style="color:#c59b27;margin-right:6px;"></i> Crop Promotion Banner', (croppedFile, previewUrl)=>{
    window._vbCroppedAdFile = croppedFile;
    const box = document.getElementById('vb-ad-crop-preview-box');
    const img = document.getElementById('vb-ad-crop-preview-img');
    if(img) img.src = previewUrl;
    if(box) box.style.display = 'block';
    showToast('✅ Promotion image updated!');
  });
};

// VIBELY PROMOTIONS + MUSIC ADMIN TOOLS (RANDOMIZED MULTI-SLOT ROTATION)
const vbIsAdmin=()=>!!currentUser&&['sudeep@gmail.com','admin@gmail.com'].includes((currentUser.email||'').toLowerCase());
window.vbIsAdmin = vbIsAdmin;

// ==========================================
// REAL-TIME APP SHUTDOWN / MAINTENANCE SYSTEM
// ==========================================
const SHUTDOWN_DEFAULT_TITLE = "App Temporarily Closed";
const SHUTDOWN_DEFAULT_MSG = "The app is temporarily closed for scheduled maintenance. We will be back online shortly. Thank you for your patience!";
window.vbAppShutdownState = {
  isShutdown: false,
  title: SHUTDOWN_DEFAULT_TITLE,
  message: SHUTDOWN_DEFAULT_MSG
};
window._vbAdminShutdownPreview = false;
window._vbAdminLoginBypass = false;

window.vbRenderAdminShutdownPanel = () => {
  const st = window.vbAppShutdownState || {};
  const isOff = !!st.isShutdown;
  const box = document.getElementById('vb-shutdown-status-box');
  const lbl = document.getElementById('vb-shutdown-status-label');
  const ico = document.getElementById('vb-shutdown-status-icon');
  const btn = document.getElementById('vb-shutdown-toggle-btn');
  const titleIn = document.getElementById('vb-shutdown-title-input');
  const msgIn = document.getElementById('vb-shutdown-msg-input');
  if(box){
    box.classList.toggle('is-off', isOff);
    box.classList.toggle('is-live', !isOff);
  }
  if(lbl){
    lbl.textContent = isOff ? '🔴 APP SHUTDOWN ACTIVE (Locked)' : '🟢 APP LIVE (Online)';
    lbl.style.color = isOff ? '#dc2626' : '#059669';
  }
  if(ico){
    ico.className = isOff ? 'fa-solid fa-power-off' : 'fa-solid fa-circle-check';
    ico.style.color = isOff ? '#dc2626' : '#059669';
  }
  if(btn){
    btn.className = 'vb-shutdown-toggle-btn ' + (isOff ? 'turn-on' : 'turn-off');
    btn.innerHTML = isOff
      ? '<i class="fa-solid fa-play"></i> Turn OFF Shutdown &amp; Reopen App'
      : '<i class="fa-solid fa-power-off"></i> Shutdown App Now';
  }
  if(titleIn && document.activeElement !== titleIn) titleIn.value = st.title || SHUTDOWN_DEFAULT_TITLE;
  if(msgIn && document.activeElement !== msgIn) msgIn.value = st.message || SHUTDOWN_DEFAULT_MSG;
};

window.vbApplyShutdownUI = () => {
  const st = window.vbAppShutdownState || {};
  const isOff = !!st.isShutdown;
  const isAdmin = vbIsAdmin();
  const screen = document.getElementById('maintenance-screen');
  const banner = document.getElementById('admin-shutdown-banner');
  const titleEl = document.getElementById('shutdown-screen-title');
  const msgEl = document.getElementById('shutdown-screen-message');
  const adminLoginBtn = document.getElementById('shutdown-admin-login-btn');
  const closePreviewBtn = document.getElementById('shutdown-close-preview-btn');

  if(titleEl) titleEl.textContent = st.title || SHUTDOWN_DEFAULT_TITLE;
  if(msgEl) msgEl.textContent = st.message || SHUTDOWN_DEFAULT_MSG;

  const showPreview = isAdmin && !!window._vbAdminShutdownPreview;
  const shouldBlock = showPreview || (isOff && !isAdmin && !window._vbAdminLoginBypass);

  if(screen){
    screen.classList.toggle('show', shouldBlock);
  }
  if(adminLoginBtn){
    adminLoginBtn.classList.toggle('hidden', showPreview || isAdmin);
  }
  if(closePreviewBtn){
    closePreviewBtn.classList.toggle('hidden', !showPreview);
  }
  if(banner){
    banner.classList.toggle('show', isOff && isAdmin && !showPreview);
  }
  if(shouldBlock && typeof window.vbStopAllMedia === 'function'){
    window.vbStopAllMedia(null);
  }
  if(typeof window.vbSyncNativeLayerLock === 'function') window.vbSyncNativeLayerLock();
  window.vbRenderAdminShutdownPanel();
};

window.vbOpenAdminLoginFromShutdown = async () => {
  window._vbAdminLoginBypass = true;
  document.getElementById('maintenance-screen')?.classList.remove('show');
  if(currentUser && !vbIsAdmin()){
    try{ await signOut(auth); }catch(e){}
  }
  document.getElementById('auth-screen')?.classList.remove('hidden');
  document.getElementById('main-app')?.classList.add('hidden');
  showToast('Please log in with your Admin email and password.');
  if(typeof window.vbSyncNativeLayerLock === 'function') window.vbSyncNativeLayerLock();
};

window.vbPreviewShutdownScreen = () => {
  if(!vbIsAdmin()) return showToast('Admin access required.');
  const titleIn = document.getElementById('vb-shutdown-title-input')?.value.trim();
  const msgIn = document.getElementById('vb-shutdown-msg-input')?.value.trim();
  if(titleIn) document.getElementById('shutdown-screen-title').textContent = titleIn;
  if(msgIn) document.getElementById('shutdown-screen-message').textContent = msgIn;
  window._vbAdminShutdownPreview = true;
  window.vbApplyShutdownUI();
};

window.vbCloseShutdownPreview = () => {
  window._vbAdminShutdownPreview = false;
  window.vbApplyShutdownUI();
};

window.vbApplyShutdownPreset = (preset) => {
  const presets = {
    maintenance: {
      title: 'App Under Maintenance',
      message: 'The app is temporarily closed for scheduled maintenance. We will be back online shortly. Thank you for your patience!'
    },
    update: {
      title: 'New Update Coming Soon!',
      message: 'Exciting new features are being deployed to Vibely! Please check back shortly.'
    },
    server: {
      title: 'Server Upgrade In Progress',
      message: 'We are upgrading our servers for a faster, smoother experience. The app will be back soon.'
    },
    emergency: {
      title: 'Service Temporarily Paused',
      message: 'Service is temporarily paused for urgent maintenance. We will reopen as soon as possible.'
    }
  };
  const chosen = presets[preset];
  if(!chosen) return;
  const t = document.getElementById('vb-shutdown-title-input');
  const m = document.getElementById('vb-shutdown-msg-input');
  if(t) t.value = chosen.title;
  if(m) m.value = chosen.message;
  showToast('Preset loaded! Tap Save Message or Shutdown App.');
};

window.vbSaveShutdownMessage = async () => {
  if(!vbIsAdmin()) return showToast('Admin access required.');
  const title = (document.getElementById('vb-shutdown-title-input')?.value || '').trim() || SHUTDOWN_DEFAULT_TITLE;
  const message = (document.getElementById('vb-shutdown-msg-input')?.value || '').trim() || SHUTDOWN_DEFAULT_MSG;
  document.getElementById('global-loader').classList.remove('hidden');
  try{
    await setDoc(doc(db, 'app_settings', 'shutdown'), {
      isShutdown: !!window.vbAppShutdownState.isShutdown,
      title,
      message,
      updatedAt: serverTimestamp(),
      updatedBy: currentUser.email || currentUser.uid
    }, { merge: true });
    window.vbAppShutdownState.title = title;
    window.vbAppShutdownState.message = message;
    window.vbApplyShutdownUI();
    showToast('✅ Shutdown message saved!');
  }catch(e){
    console.error('Save shutdown message error:', e);
    showToast('Save failed. Check Firestore rules for app_settings.');
  }
  document.getElementById('global-loader').classList.add('hidden');
};

window.vbToggleAppShutdown = () => {
  if(!vbIsAdmin()) return showToast('Admin access required.');
  const nextState = !window.vbAppShutdownState.isShutdown;
  const confirmText = nextState
    ? 'Are you sure you want to shut down the app? Regular users will not be able to access it.'
    : 'Turn off Shutdown mode and reopen the app for everyone?';
  window.openProConfirm(confirmText, async () => {
    const title = (document.getElementById('vb-shutdown-title-input')?.value || '').trim() || window.vbAppShutdownState.title || SHUTDOWN_DEFAULT_TITLE;
    const message = (document.getElementById('vb-shutdown-msg-input')?.value || '').trim() || window.vbAppShutdownState.message || SHUTDOWN_DEFAULT_MSG;
    document.getElementById('global-loader').classList.remove('hidden');
    try{
      await setDoc(doc(db, 'app_settings', 'shutdown'), {
        isShutdown: nextState,
        title,
        message,
        updatedAt: serverTimestamp(),
        updatedBy: currentUser.email || currentUser.uid
      }, { merge: true });
      window.vbAppShutdownState = { isShutdown: nextState, title, message };
      window.vbApplyShutdownUI();
      showToast(nextState ? '🔴 App Shutdown Activated!' : '🟢 App is now LIVE again!');
    }catch(e){
      console.error('Toggle shutdown error:', e);
      showToast('Failed to update shutdown status. Check Firestore rules.');
    }
    document.getElementById('global-loader').classList.add('hidden');
  });
};

window.vbCheckShutdownStatus = async () => {
  const btn = document.getElementById('shutdown-check-btn');
  if(btn){ btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Checking...'; }
  try{
    const snap = await getDoc(doc(db, 'app_settings', 'shutdown'));
    if(snap.exists()){
      const d = snap.data() || {};
      window.vbAppShutdownState = {
        isShutdown: !!d.isShutdown,
        title: d.title || SHUTDOWN_DEFAULT_TITLE,
        message: d.message || SHUTDOWN_DEFAULT_MSG
      };
    }else{
      window.vbAppShutdownState.isShutdown = false;
    }
    window.vbApplyShutdownUI();
    showToast(window.vbAppShutdownState.isShutdown ? 'App is still under maintenance. Please check again shortly.' : '🟢 App is back online!');
  }catch(e){
    showToast('Could not check status. Please check your internet connection.');
  }
  if(btn){ btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-rotate"></i> Check Again'; }
};

// Real-time listener for App Shutdown (active immediately for everyone)
onSnapshot(doc(db, 'app_settings', 'shutdown'), (snap) => {
  if(snap.exists()){
    const d = snap.data() || {};
    window.vbAppShutdownState = {
      isShutdown: !!d.isShutdown,
      title: d.title || SHUTDOWN_DEFAULT_TITLE,
      message: d.message || SHUTDOWN_DEFAULT_MSG
    };
  }else{
    window.vbAppShutdownState = {
      isShutdown: false,
      title: SHUTDOWN_DEFAULT_TITLE,
      message: SHUTDOWN_DEFAULT_MSG
    };
  }
  window.vbApplyShutdownUI();
}, (err) => {
  console.warn('App shutdown listener unavailable:', err);
});
window.vbAllAds = [];

function vbShuffleArray(arr){
  const a = [...arr];
  for(let i = a.length - 1; i > 0; i--){
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function vbBuildAdCardHTML(ad){
  const esc = s => String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  return `<article class="vb-ad-card"><span class="vb-ad-sponsored-pill"><i class="fa-solid fa-sparkles" style="margin-right:4px;"></i>Sponsored</span><img src="${esc(ad.imageUrl)}" alt="Sponsored promotion" loading="lazy"><div class="vb-ad-meta"><div class="vb-ad-title">${esc(ad.title||'Sponsored')}</div><a class="vb-ad-cta" href="${esc(ad.targetUrl)}" target="_blank" rel="noopener noreferrer">${esc(ad.buttonText||'Learn More')} <i class="fa-solid fa-arrow-up-right-from-square" style="margin-left:6px"></i></a></div></article>`;
}

// Fill top ad slot (ONLY 1 random ad) + all in-feed ad slots with distinct shuffled promotions
window.vbFillAllAdSlots = () => {
  const ads = Array.isArray(window.vbAllAds) ? window.vbAllAds : [];
  const topHost = document.getElementById('vibely-home-ads');
  const infeedSlots = document.querySelectorAll('#home-feed .vb-infeed-ad-slot');

  if(!ads.length){
    if(topHost) topHost.innerHTML = '';
    infeedSlots.forEach(s => { s.innerHTML = ''; });
    return;
  }

  let deck = vbShuffleArray(ads);
  let idx = 0;
  let lastShownId = null;
  const pickNext = () => {
    if(idx >= deck.length){
      deck = vbShuffleArray(ads);
      if(deck.length > 1 && deck[0].id === lastShownId){
        [deck[0], deck[1]] = [deck[1], deck[0]];
      }
      idx = 0;
    }
    const picked = deck[idx++];
    lastShownId = picked.id;
    return picked;
  };

  if(topHost){
    topHost.innerHTML = vbBuildAdCardHTML(pickNext());
  }
  infeedSlots.forEach(slot => {
    slot.innerHTML = vbBuildAdCardHTML(pickNext());
  });
};

async function vbLoadAds(force = false){
  const AD_CACHE_KEY = 'vb_ads_cache_v1';
  const AD_CACHE_TTL = 10 * 60 * 1000;
  try{
    if(!force){
      const raw = localStorage.getItem(AD_CACHE_KEY);
      if(raw){
        const parsed = JSON.parse(raw);
        if(parsed && Array.isArray(parsed.ads) && (Date.now() - vbToNum(parsed.ts, 0)) < AD_CACHE_TTL){
          window.vbAllAds = parsed.ads;
          window.vbFillAllAdSlots();
          return;
        }
      }
    }
    const snap = await getDocs(collection(db,'advertisements'));
    window.vbAllAds = snap.docs
      .map(d=>({id:d.id,...d.data()}))
      .filter(a=>a.active!==false && a.imageUrl && a.targetUrl);
    try{ localStorage.setItem(AD_CACHE_KEY, JSON.stringify({ ts: Date.now(), ads: window.vbAllAds })); }catch(ce){}
    window.vbFillAllAdSlots();
  }catch(e){
    console.warn('Ad feed unavailable',e);
  }
}

window.vbSaveAd=async()=>{
  if(!vbIsAdmin())return showToast('Admin access required.');
  const title=document.getElementById('vb-ad-title').value.trim(), targetUrl=document.getElementById('vb-ad-url').value.trim();
  const buttonText=document.getElementById('vb-ad-button').value.trim()||'Learn More';
  const file = window._vbCroppedAdFile || document.getElementById('vb-ad-image').files[0];
  if(!title||!targetUrl||!file)return showToast('Enter title, destination link and choose an image.');
  try{
    new URL(targetUrl);
    document.getElementById('global-loader').classList.remove('hidden');
    const compAdImg=await compressImage(file,1080,0.74);
    const uploaded=await uploadWithProgress(compAdImg,'postStory',()=>{});
    uploaded.secure_url=optimizeCloudinaryUrl(uploaded.secure_url,'image');
    await addDoc(collection(db,'advertisements'),{title,targetUrl,buttonText,imageUrl:uploaded.secure_url,active:true,createdAt:serverTimestamp(),createdBy:currentUser.uid});
    document.getElementById('vb-ad-form').reset();
    window._vbRawAdFile = null;
    window._vbCroppedAdFile = null;
    const prevBox = document.getElementById('vb-ad-crop-preview-box');
    if(prevBox) prevBox.style.display = 'none';
    showToast('Promotion published.');
    window.vbLoadAdminAds();
    vbLoadAds(true);
  }catch(e){showToast('Could not publish promotion. Check the image and link.');console.error(e);}
  finally{document.getElementById('global-loader').classList.add('hidden');}
};
window.vbLoadAdminAds=async()=>{
 const el=document.getElementById('vb-admin-ads-list');if(!el)return;
 el.innerHTML='<p>Loading promotions…</p>';
 try{const snap=await getDocs(collection(db,'advertisements'));el.innerHTML=snap.empty?'<p>No promotions added yet.</p>':'';
 snap.forEach(d=>{const a=d.data(),card=document.createElement('div');card.className='vb-admin-card';
 card.innerHTML=`<b>${vbEsc(a.title||'Promotion')}</b><p style="font-size:12px;word-break:break-all">${vbEsc(a.targetUrl||'')}</p><img src="${vbSafeUrl(a.imageUrl)}" style="width:100%;max-height:130px;object-fit:cover;border-radius:10px;margin:8px 0"><button class="action-btn" style="color:#dc2626" onclick="window.vbDeleteAd('${vbEsc(d.id)}')">Delete</button>`;el.appendChild(card);});
 }catch(e){el.innerHTML='<p style="color:#dc2626">Could not load promotions.</p>';}
};
window.vbDeleteAd=async(id)=>{if(!vbIsAdmin())return;try{await deleteDoc(doc(db,'advertisements',id));showToast('Promotion deleted.');window.vbLoadAdminAds();vbLoadAds(true);}catch(e){showToast('Delete failed.');}};
window.vbDeleteMusic=async(colName,docId)=>{
 if(!vbIsAdmin())return showToast('Admin access required.');
 window.openProConfirm('Delete this audio from the library?',async()=>{
  try{
   await deleteDoc(doc(db,colName,docId));
   if(typeof window._vbInvalidateMusicCache === 'function') window._vbInvalidateMusicCache();
   showToast('Audio deleted.');
   window.vbLoadAdminMusic();
  }catch(e){console.error(e);showToast('Could not delete audio.');}
 });
};
let _vbAdminMusicSongs = [];
function renderAllAdminMusic(){
 const el=document.getElementById('vb-admin-music-list');if(!el)return;
 el.innerHTML='';
 if(!_vbAdminMusicSongs.length){
  el.innerHTML='<p style="color:#8892a6;text-align:center;padding:16px;">No cloud audios found yet. Upload an audio file above!</p>';
  return;
 }
 const esc=s=>String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
 const frag=document.createDocumentFragment();
 _vbAdminMusicSongs.forEach(m=>{
  const row=document.createElement('div');row.className='vb-admin-card';
  row.innerHTML=`<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
    <div style="min-width:0;flex:1;">
      <b style="display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(m.name)}</b>
      <p style="font-size:11.5px;color:#7d715c;margin-top:2px;">${esc(m.artist)} · <span style="color:#b8860b;">${esc(m.collectionName||'cloud')}</span></p>
    </div>
    ${m.deletable?`<button type="button" class="action-btn" style="flex:0 0 auto;padding:6px 12px;font-size:11px;color:#dc2626;" onclick="window.vbDeleteMusic('${esc(m.collectionName)}','${esc(m.id)}')"><i class="fa-solid fa-trash"></i></button>`:''}
  </div>
  <audio controls preload="none" src="${esc(m.url)}" style="width:100%;margin-top:10px;height:38px;"></audio>`;
  frag.appendChild(row);
 });
 const footer=document.createElement('div');footer.className='vb-music-loader';
 footer.innerHTML=`<span style="font-size:11.5px;color:#8892a6;">Showing all ${_vbAdminMusicSongs.length} audios</span><button type="button" class="vb-music-refresh-btn" onclick="window.vbLoadAdminMusic()"><i class="fa-solid fa-rotate"></i> Refresh</button>`;
 frag.appendChild(footer);
 el.appendChild(frag);
}
window.vbLoadAdminMusic=async()=>{
 const el=document.getElementById('vb-admin-music-list');if(!el)return;
 el.innerHTML='<div class="spinner" style="margin:18px auto;"></div>';
 _vbAdminMusicSongs=await window.loadAdminMusicLibrary(true);
 const countHead=document.getElementById('vb-admin-music-count');
 if(countHead) countHead.textContent=`(${_vbAdminMusicSongs.length})`;
 renderAllAdminMusic();
};
window.vbAddMusic=async()=>{
 if(!vbIsAdmin())return showToast('Admin access required.');
 const fileInput=document.getElementById('vb-song-file');
 const audioFile=fileInput && fileInput.files ? fileInput.files[0] : null;
 let name=document.getElementById('vb-song-name').value.trim();
 const artist=document.getElementById('vb-song-artist').value.trim()||'Vibely Cloud Audio';
 let url=document.getElementById('vb-song-url').value.trim();
 if(!audioFile && !url) return showToast('Please choose an audio file or enter an audio URL.');
 if(!name && audioFile) name=audioFile.name.replace(/\.[^/.]+$/,'');
 if(!name) return showToast('Please enter a song name.');
 const uid = currentUser.uid;
 const musicForm = document.getElementById('vb-music-form');
 if(!audioFile){
  try{ new URL(url); }catch(e){ return showToast('Enter a valid audio URL.'); }
 }
 if(musicForm) musicForm.reset();
 const job = vbCreateUploadJob({
  label: 'Uploading Audio...',
  sub: name,
  icon: 'fa-music'
 });
 (async ()=>{
  try{
   let finalUrl = url;
   if(audioFile){
    const uploaded=await uploadWithProgress(audioFile,'postStory',(pct)=>{
     job.setProgress(Math.min(95, pct), 'Uploading Audio...', name);
    }, (xhr) => job.setXhr(xhr));
    if(job.cancelled) return;
    finalUrl=uploaded.secure_url;
   }
   await addDoc(collection(db,'music'),{
    name, artist, url: finalUrl, source: audioFile ? 'cloudinary' : 'url',
    createdAt: serverTimestamp(), timestamp: Date.now(), createdBy: uid
   });
   if(typeof window._vbInvalidateMusicCache === 'function') window._vbInvalidateMusicCache();
   job.complete('Audio Saved!', name);
   showToast('🎵 Audio uploaded to Cloudinary & saved!');
   if(document.getElementById('admin-sec-music')?.style.display === 'block') window.vbLoadAdminMusic();
  }catch(e){
   if(job.cancelled || e?.isCancelled) return;
   console.error('Admin audio upload error:',e);
   job.fail('Audio upload failed', 'Check file or connection');
   showToast('Could not upload audio. Please check file or connection.');
  }
 })();
};
window.vbPublishExternalReel=async()=>{
 if(!vbIsAdmin())return showToast('Admin access required.');
 const urlInput=document.getElementById('vb-tg-reel-url');
 const capInput=document.getElementById('vb-tg-reel-caption');
 const mediaUrl=(urlInput?.value||'').trim();
 const caption=(capInput?.value||'').trim();
 if(!mediaUrl||!/^https?:\/\//i.test(mediaUrl))return showToast('Please enter a valid .mp4 or .webm video URL.');
 document.getElementById('global-loader')?.classList.remove('hidden');
 try{
  await addDoc(collection(db,'reels'),{
   uid:currentUser.uid,
   mediaUrl,
   source:'telegram_admin_link',
   caption,
   timestamp:serverTimestamp(),
   likes:[],comments:[]
  });
  if(urlInput)urlInput.value='';
  if(capInput)capInput.value='';
  window.allReelsGlobal=[];
  showToast('✅ Telegram Reel Published!');
 }catch(e){
  console.error(e);
  showToast('Failed to publish reel.');
 }finally{
  document.getElementById('global-loader')?.classList.add('hidden');
 }
};
(function injectVibelyAdminTools(){
 const tabs=document.querySelector('#admin-panel-page > div[style*="display:flex;flex-wrap:wrap;gap:10px"]');if(!tabs||document.getElementById('btn-admin-promotions'))return;
 const addTab=(id,label,section)=>{const b=document.createElement('button');b.id='btn-admin-'+id;b.className='action-btn';b.innerHTML=label;b.onclick=()=>window.showAdminSection(section);tabs.appendChild(b);};
 addTab('promotions','Promotions','promotions');addTab('music','Music','music');addTab('tgreels','<i class="fa-brands fa-telegram" style="color:#0ea5e9;"></i> TG Reels','tgreels');
 const panel=document.getElementById('admin-panel-page');
 const ad=document.createElement('div');ad.id='admin-sec-promotions';ad.className='admin-sec';ad.style.cssText='display:none;padding:16px';
 ad.innerHTML=`<div class="vb-admin-card"><h3 style="margin-bottom:12px">Create Promotion</h3><form id="vb-ad-form" onsubmit="event.preventDefault();vbSaveAd()"><label>Ad title</label><input id="vb-ad-title" required placeholder="Promotion title"><label>Destination link</label><input id="vb-ad-url" type="url" required placeholder="https://example.com"><label>Button text</label><input id="vb-ad-button" placeholder="Click / Play / Apply"><label>Ad image (Auto-opens Cropper)</label><input id="vb-ad-image" type="file" accept="image/*" required onchange="window.vbHandleAdImagePick(this)"><div id="vb-ad-crop-preview-box" class="vb-ad-preview-box"><img id="vb-ad-crop-preview-img" src="" alt="Cropped ad preview"><button type="button" class="action-btn" style="padding:8px 14px;font-size:12px;" onclick="window.vbRecropAdImage()"><i class="fa-solid fa-crop-simple"></i> Re-crop Image</button></div><button class="publish-btn" type="submit">Upload & Publish Ad</button></form></div><h3>Published Promotions</h3><div id="vb-admin-ads-list"></div>`;
 const music=document.createElement('div');music.id='admin-sec-music';music.className='admin-sec';music.style.cssText='display:none;padding:16px';
 music.innerHTML=`<div class="vb-admin-card"><h3 style="margin-bottom:12px"><i class="fas fa-cloud-arrow-up" style="color:#c59b27;margin-right:6px;"></i>Upload Audio to Cloudinary</h3><form id="vb-music-form" onsubmit="event.preventDefault();vbAddMusic()"><label>Choose Audio File (MP3 / M4A / WAV)</label><input id="vb-song-file" type="file" accept="audio/*" onchange="if(this.files[0] && !document.getElementById('vb-song-name').value.trim()) document.getElementById('vb-song-name').value=this.files[0].name.replace(/\\.[^/.]+$/,'')"><label>Song Name</label><input id="vb-song-name" placeholder="Auto-filled from audio file"><label>Artist (Optional)</label><input id="vb-song-artist" placeholder="Artist name"><label>Or Paste Audio URL (Optional)</label><input id="vb-song-url" type="url" placeholder="https://...mp3 (leave empty if uploading file)"><button class="publish-btn" type="submit"><i class="fas fa-music"></i> Upload &amp; Save Audio</button></form></div><h3 style="margin:14px 0 8px;">All Cloud Audios <span id="vb-admin-music-count" style="color:#b8860b;font-size:14px;"></span></h3><div id="vb-admin-music-list"></div>`;
 const tgreels=document.createElement('div');tgreels.id='admin-sec-tgreels';tgreels.className='admin-sec';tgreels.style.cssText='display:none;padding:16px';
 tgreels.innerHTML=`<div class="vb-admin-card"><h3 style="margin-bottom:10px;color:#1a1a2e;"><i class="fa-brands fa-telegram" style="color:#0ea5e9;margin-right:6px;"></i>Add Telegram / External Reel</h3><p style="font-size:12px;color:#64748b;margin-bottom:12px;">Paste a direct .mp4 / .webm link from your Telegram Worker to publish a Reel in one click without using Cloudinary bandwidth.</p><a href="${TG_WORKER_ORIGIN}/list" target="_blank" rel="noopener noreferrer" class="action-btn" style="display:flex;align-items:center;justify-content:center;gap:6px;text-decoration:none;margin-bottom:14px;"><i class="fa-solid fa-up-right-from-square"></i> Open Telegram Video Links (/list)</a><form id="vb-tgreel-form" onsubmit="event.preventDefault();window.vbPublishExternalReel()"><label for="vb-tg-reel-url">Video Direct .mp4 / .webm URL</label><input type="url" id="vb-tg-reel-url" required placeholder="https://vibely-video.sudiptak503.workers.dev/v/..."><label for="vb-tg-reel-caption">Caption (Optional)</label><input type="text" id="vb-tg-reel-caption" placeholder="Write reel caption..."><button type="submit" class="publish-btn"><i class="fa-solid fa-rocket"></i> Publish Reel Now</button></form></div>`;
 panel.append(ad,music,tgreels);
 const original=window.showAdminSection;
 window.showAdminSection=(sec)=>{if(sec==='promotions'||sec==='music'||sec==='tgreels'){document.querySelectorAll('.admin-sec').forEach(x=>x.style.display='none');document.querySelectorAll('#admin-panel-page .action-btn').forEach(x=>x.classList.remove('primary'));document.getElementById('admin-sec-'+sec).style.display='block';document.getElementById('btn-admin-'+sec).classList.add('primary');if(sec==='promotions')window.vbLoadAdminAds();if(sec==='music')window.vbLoadAdminMusic();}else original(sec);};
})();

window.loadAdminPanel = async () => {
  const list=document.getElementById('admin-user-list');
  if(!list) return;
  list.innerHTML='<div class="spinner" style="margin:20px auto;"></div>';
  const querySnapshot=await getDocs(query(collection(db,"users"), limit(200)));
  list.innerHTML='';
  let userCount = 0;
  querySnapshot.forEach((docSnap)=>{
    const u=docSnap.data();
    const uid=docSnap.id;
    if(u.isDeleted) return;
    userCount++;
    const isBlocked=u.isBlocked||false;
    const div=document.createElement('div');
    div.className='list-item';
    div.style.border='1px solid #eef2f7';
    div.style.marginBottom='10px';
    div.style.borderRadius='14px';
    div.innerHTML=`
      <img src="${u.avatar||'https://picsum.photos/100'}" style="width:50px;height:50px;border-radius:50%;object-fit:cover;">
      <div class="list-item-content" style="flex:1;">
        <strong>${vbEsc(u.name||'Unknown')}</strong>
        <span style="font-size:11px;">${vbEsc(u.email||'No Email')}</span>
        <span style="color:${isBlocked?'red':'green'};font-weight:bold;">${isBlocked?'BLOCKED':'ACTIVE'}</span>
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;">
        <button class="action-btn" style="background:${isBlocked?'#28a745':'#ffc107'};color:#fff;padding:6px 12px;font-size:11px;" onclick="window.toggleAdminBlockUser('${uid}',${isBlocked})">
          ${isBlocked?'Unblock':'Block'}
        </button>
      </div>`;
    list.appendChild(div);
  });
  if(userCount===0){
    list.innerHTML='<p style="text-align:center;color:#8892a6;">No users.</p>';
  }
  // Reports count
  try{
    const rSnap = await getDocs(query(collection(db,"reports"), where("status","==","pending")));
    const badge = document.getElementById('reports-count-badge');
    if(badge){
      if(rSnap.size > 0){
        badge.innerText = rSnap.size;
        badge.style.display='inline-block';
      }else{
        badge.style.display='none';
      }
    }
  }catch(e){}
};

window.toggleAdminBlockUser = async (uid,currentStatus) => {
  await updateDoc(doc(db,"users",uid),{isBlocked:!currentStatus});
  const u=allUsers.find(x=>x.uid===uid);
  if(u) u.isBlocked=!currentStatus;
  showToast(currentStatus?"User Unblocked":"User Blocked");
  window.loadAdminPanel();
};

// ---- Reports management ----
window.loadAdminReports = async () => {
  const container = document.getElementById('admin-reports-list');
  container.innerHTML='<div class="spinner" style="margin:20px auto;"></div>';
  try{
    const snap = await getDocs(query(collection(db,"reports"), where("status","==","pending")));
    container.innerHTML='';
    if(snap.empty){
      container.innerHTML='<p style="font-size:13px;color:#8892a6;text-align:center;padding:20px;">No pending reports.</p>';
      return;
    }
    // Sort by timestamp desc
    const arr = [];
    snap.forEach(d=>arr.push({id:d.id,...d.data()}));
    arr.sort((a,b)=>b.timestamp-a.timestamp);

    for(const r of arr){
      const reporter = allUsers.find(u=>u.uid===r.reporterUid)||{name:'User',avatar:'https://picsum.photos/100'};
      const reported = allUsers.find(u=>u.uid===r.reportedUserUid)||{name:'User',avatar:'https://picsum.photos/100'};
      let thumb = '';
      let preview = '';
      if(r.contentType==='post'){
        const pSnap = await getDoc(doc(db,"posts",r.contentId));
        if(pSnap.exists()){
          const p = pSnap.data();
          const isVid = isVideoMediaUrl(p.mediaUrl);
          thumb = isVid ? `<video src="${p.mediaUrl}" class="report-thumb" muted></video>` : `<img src="${p.mediaUrl}" class="report-thumb">`;
          preview = p.caption ? `<p style="font-size:12px;color:#4a5568;margin-bottom:10px;">"${vbEsc(p.caption)}"</p>` : '';
        } else {
          thumb = '<p style="font-size:12px;color:#ef4444;">Post already deleted</p>';
        }
      } else if(r.contentType==='reel'){
        const rSnap = await getDoc(doc(db,"reels",r.contentId));
        if(rSnap.exists()){
          const p = rSnap.data();
          thumb = `<video src="${p.mediaUrl}" class="report-thumb" muted></video>`;
        }
      } else if(r.contentType==='story'){
        thumb = '<p style="font-size:12px;color:#8892a6;padding:10px;background:#f8fafc;border-radius:10px;text-align:center;">Story (24h expires)</p>';
      } else if(r.contentType==='user'){
        thumb = `<div style="display:flex;gap:10px;align-items:center;margin-bottom:10px;"><img src="${reported.avatar}" style="width:44px;height:44px;border-radius:50%;"><span style="font-weight:600;">${vbEsc(reported.name)}</span></div>`;
      } else if(r.contentType==='comment'){
        thumb = '<p style="font-size:12px;color:#8892a6;padding:10px;background:#f8fafc;border-radius:10px;text-align:center;">Comment report</p>';
      }
      const card = document.createElement('div');
      card.className='report-card';
      card.innerHTML=`
        <div class="report-head">
          <img src="${reporter.avatar}">
          <div style="flex:1;">
            <strong style="font-size:13px;">${vbEsc(reporter.name)}</strong>
            <div style="font-size:11px;color:#8892a6;">reported <b>${vbEsc(reported.name)}</b> • ${vbEsc(r.contentType)}</div>
            <div style="font-size:11px;color:#ef4444;font-weight:600;margin-top:3px;">Reason: ${vbEsc(r.reason)}</div>
          </div>
        </div>
        ${thumb}
        ${preview}
        <div class="report-actions">
          ${r.contentType==='post' ? `<button style="background:#ef4444;color:#fff;" onclick="adminDeleteContent('posts','${r.contentId}','${r.id}')"><i class="fa-solid fa-trash"></i> Delete Post</button>` : ''}
          ${r.contentType==='reel' ? `<button style="background:#ef4444;color:#fff;" onclick="adminDeleteContent('reels','${r.contentId}','${r.id}')"><i class="fa-solid fa-trash"></i> Delete Reel</button>` : ''}
          ${r.contentType==='story' ? `<button style="background:#ef4444;color:#fff;" onclick="adminDeleteContent('stories','${r.contentId}','${r.id}')"><i class="fa-solid fa-trash"></i> Delete Story</button>` : ''}
          ${r.contentType==='user' ? `<button style="background:#ef4444;color:#fff;" onclick="adminBlockReportedUser('${r.reportedUserUid}','${r.id}')"><i class="fa-solid fa-ban"></i> Block User</button>` : ''}
          <button style="background:#f8fafc;color:#1a1a2e;border:1px solid #eef2f7;" onclick="adminDismissReport('${r.id}')"><i class="fa-solid fa-check"></i> Dismiss</button>
        </div>`;
      container.appendChild(card);
    }
  }catch(e){
    console.error(e);
    container.innerHTML='<p style="font-size:12px;color:#ef4444;text-align:center;padding:20px;">Failed to load reports.</p>';
  }
};

window.adminDeleteContent = (collectionName, contentId, reportId) => {
  window.openProConfirm("Delete this content permanently?", async () => {
    try{
      await deleteDoc(doc(db,collectionName,contentId));
      if(reportId){
        await updateDoc(doc(db,"reports",reportId),{status:'actioned', actionedAt:serverTimestamp()});
      }
      if(collectionName==='posts'){ allPosts = allPosts.filter(p=>p.id!==contentId); window.allPosts=allPosts; renderHomeFeed(); }
      if(collectionName==='reels'){ window.allReelsGlobal = (window.allReelsGlobal||[]).filter(r=>r.id!==contentId); }
      showToast('✅ Content removed');
      if(reportId) loadAdminReports();
      else adminLoadContent(collectionName);
      window.loadAdminPanel();
    }catch(e){ console.error(e); showToast('Delete failed'); }
  });
};

window.adminBlockReportedUser = async (uid, reportId) => {
  window.openProConfirm("Block this user?", async () => {
    await updateDoc(doc(db,"users",uid),{isBlocked:true});
    await updateDoc(doc(db,"reports",reportId),{status:'actioned', actionedAt:serverTimestamp()});
    showToast('User blocked');
    loadAdminReports();
    window.loadAdminPanel();
  });
};

window.adminDismissReport = async (reportId) => {
  await updateDoc(doc(db,"reports",reportId),{status:'dismissed', dismissedAt:serverTimestamp()});
  showToast('Report dismissed');
  loadAdminReports();
  window.loadAdminPanel();
};

// ---- All content moderation ----
window.adminLoadContent = async (colName) => {
  const container = document.getElementById('admin-content-list');
  container.innerHTML='<div class="spinner" style="margin:20px auto;"></div>';
  document.querySelectorAll('#admin-sec-content .action-btn').forEach(b=>b.classList.remove('primary'));
  document.getElementById('admin-content-tab-'+colName).classList.add('primary');
  try{
    const snap = await getDocs(query(collection(db, colName), limit(50)));
    container.innerHTML='';
    if(snap.empty){
      container.innerHTML='<p style="font-size:12px;color:#8892a6;text-align:center;padding:20px;">No content.</p>';
      return;
    }
    const arr = [];
    snap.forEach(d=>arr.push({id:d.id,...d.data()}));
    arr.sort((a,b)=>{
      const ta = a.timestamp?.toMillis?.() || 0;
      const tb = b.timestamp?.toMillis?.() || 0;
      return tb - ta;
    });
    for(const item of arr.slice(0, 40)){
      const owner = allUsers.find(u=>u.uid===item.uid) || {name:'Unknown', avatar:'https://picsum.photos/100'};
      const isVid = item.mediaUrl && isVideoMediaUrl(item.mediaUrl);
      const card = document.createElement('div');
      card.className='report-card';
      card.innerHTML=`
        <div class="report-head">
          <img src="${owner.avatar}">
          <div style="flex:1;">
            <strong style="font-size:13px;">${vbEsc(owner.name)}</strong>
            <div style="font-size:11px;color:#8892a6;">${formatPostDate(item.timestamp)}</div>
          </div>
        </div>
        ${item.mediaUrl ? (isVid ? `<video src="${item.mediaUrl}" class="report-thumb" muted controls></video>` : `<img src="${item.mediaUrl}" class="report-thumb">`) : ''}
        ${item.caption ? `<p style="font-size:12px;color:#4a5568;margin-bottom:10px;">${vbEsc(item.caption)}</p>` : ''}
        <div class="report-actions">
          <button style="background:#ef4444;color:#fff;" onclick="adminDeleteContent('${colName}','${item.id}','')"><i class="fa-solid fa-trash"></i> Delete</button>
        </div>`;
      container.appendChild(card);
    }
  }catch(e){
    console.error(e);
    container.innerHTML='<p style="font-size:12px;color:#ef4444;text-align:center;padding:20px;">Load failed.</p>';
  }
};

// ==========================================
// REELS
// ==========================================
window.switchProfileTab = async (tab) => {
  const tabPosts=document.getElementById('tab-posts');
  const tabReels=document.getElementById('tab-reels');
  const targetTab=document.getElementById(`tab-${tab}`);
  const profilePosts=document.getElementById('profile-posts');
  const profileReels=document.getElementById('profile-reels');
  if(!profileReels) return;
  if(tabPosts) tabPosts.classList.remove('active');
  if(tabReels) tabReels.classList.remove('active');
  if(targetTab) targetTab.classList.add('active');
  if(tab==='posts'){
    if(profilePosts) profilePosts.classList.remove('hidden');
    if(profileReels) profileReels.classList.add('hidden');
  }else{
    if(profilePosts) profilePosts.classList.add('hidden');
    if(profileReels) profileReels.classList.remove('hidden');
    const uid=window.globalProfileUid||(auth.currentUser?auth.currentUser.uid:null);
    profileReels.innerHTML='<div class="spinner" style="margin:20px auto;"></div>';
    const q=query(collection(db,"reels"),where("uid","==",uid));
    const snap=await getDocs(q);
    profileReels.innerHTML='';
    if(snap.empty){
      profileReels.innerHTML='<p style="text-align:center;width:100%;padding:20px;color:#8892a6;">No reels yet.</p>';
      return;
    }
    snap.forEach(docSnap=>{
      const r=docSnap.data();
      const isCloud=(r.mediaUrl||'').includes('cloudinary.com');
      let thumbHtml='';
      if(isCloud){
        const thumbUrl=r.mediaUrl.replace('/upload/','/upload/w_400,h_400,c_fill,so_0/').replace(/\.(mp4|webm|mov)$/i,'.jpg');
        thumbHtml=`<img src="${thumbUrl}" style="width:100%;height:100%;object-fit:cover;" loading="lazy">`;
      }else{
        thumbHtml=`<video class="vb-thumb-video" src="${r.mediaUrl}#t=0.1" muted playsinline webkit-playsinline preload="metadata" onloadeddata="try{if(this.currentTime===0)this.currentTime=0.1;}catch(e){}"></video>`;
      }
      const div=document.createElement('div');
      div.className='grid-item';
      div.innerHTML=`
        ${thumbHtml}
        <i class="fa-solid fa-play" style="position:absolute;top:6px;right:6px;color:#fff;font-size:12px;text-shadow:0 1px 2px rgba(0,0,0,.8);"></i>`;
      div.onclick=()=>window.navigateTo('reels',docSnap.id);
      profileReels.appendChild(div);
    });
  }
};

window.loadReels = async (targetReelId = null) => {
  const container=document.getElementById('reels-feed-container');
  if(!container) return;
  if(window.allReelsGlobal.length===0){
    container.innerHTML='<div class="spinner" style="margin:50vh auto;"></div>';
    const q=query(collection(db,"reels"));
    const snap=await getDocs(q);
    if(snap.empty){
      container.innerHTML='<p style="color:#fff;text-align:center;margin-top:50vh;">No reels yet.</p>';
      return;
    }
    snap.forEach(docSnap=>window.allReelsGlobal.push({id:docSnap.id,...docSnap.data()}));
  }
  container.innerHTML='';
  let shuffledReels=[...window.allReelsGlobal].sort(()=>Math.random()-0.5);
  if(typeof window.vbOrderReelsWithAlgo === 'function'){ shuffledReels = window.vbOrderReelsWithAlgo(shuffledReels); }
  if(targetReelId){ const targetIndex=shuffledReels.findIndex(r=>r.id===targetReelId); if(targetIndex>0){ const [targetReel]=shuffledReels.splice(targetIndex,1); shuffledReels.unshift(targetReel); } }
  let currentlyRendered=0;
  const renderNextReel=async()=>{
    if(currentlyRendered>=shuffledReels.length) return;
    const reel=shuffledReels[currentlyRendered];
    currentlyRendered++;
    const reelId=reel.id;
    const uSnap=await getDoc(doc(db,"users",reel.uid));
    const u=uSnap.exists()?uSnap.data():{name:'User',avatar:'https://picsum.photos/100',followers:[]};
    const div=document.createElement('div');
    div.className='reel-item';
    div.id='reel-item-'+reelId;
    const isLiked=reel.likes && auth.currentUser && reel.likes.includes(auth.currentUser.uid);
    const isFollowing=u.followers && auth.currentUser && u.followers.includes(auth.currentUser.uid);
    const isMyReel=auth.currentUser && reel.uid===auth.currentUser.uid;
    if(window.vbOffline){
      window.vbOffline.registerMedia('reel', reelId, {
        mediaUrl: reel.mediaUrl || '',
        caption: reel.caption || '',
        creatorName: u.name || 'Creator',
        creatorAvatar: u.avatar || ''
      });
    }
    div.innerHTML=`
      <div class="reel-video-wrapper" style="position:relative;width:100%;height:100%;">
        <video class="reel-video" data-stream-src="${reel.mediaUrl}" data-vb-media-key="reel:${reelId}" loop playsinline webkit-playsinline preload="none" ${window.isReelsMuted?'muted':''}></video>
        <div class="reel-volume-indicator"><i class="fas fa-volume-up"></i></div><button class="reel-sound-toggle" aria-label="Toggle sound" onclick="event.stopPropagation();window.toggleReelSound(this)" style="position:absolute;top:max(16px, env(safe-area-inset-top));right:14px;z-index:20;border:1px solid rgba(255,255,255,.45);border-radius:50%;width:42px;height:42px;background:rgba(0,0,0,.45);color:#fff;font-size:18px"><i class="fas fa-volume-up"></i></button>
        <div class="reel-overlay">
          <div class="reel-info">
            <div class="reel-user" onclick="event.stopPropagation();window.viewProfile('${reel.uid}');">
              <img src="${u.avatar||'https://picsum.photos/100'}">
              <div style="display:flex;flex-direction:column;justify-content:center;">
                <div style="display:flex;align-items:center;gap:8px;">
                  <span style="font-weight:600;font-size:14px;text-shadow:1px 1px 2px #000;">${vbEsc(u.name)}</span>
                  ${!isMyReel?`<button class="reel-follow-btn" onclick="event.stopPropagation();window.toggleReelFollow('${reel.uid}',this);">${isFollowing?'Following':'Follow'}</button>`:''}
                </div>
              </div>
            </div>
            <div style="font-size:13px;text-shadow:1px 1px 2px #000;margin-top:6px;">${vbEsc(reel.caption||'')}</div>
            <button type="button" class="vb-reel-offline-pill" data-vb-ol-btn="reel:${reelId}" onclick="event.stopPropagation();window.vbOffline && window.vbOffline.handleButtonClick('reel','${reelId}')">
              <i class="fa-solid fa-cloud-arrow-down"></i><span>Save Offline</span>
            </button>
          </div>
          <div class="reel-actions">
            <div class="reel-action-btn like-btn-wrap" onclick="event.stopPropagation();window.toggleReelLike('${reelId}',this)">
              <i class="${isLiked?'fa-solid':'fa-regular'} fa-heart" style="color:${isLiked?'#ef4444':'#fff'};"></i>
              <span class="likes-count">${(reel.likes||[]).length}</span>
            </div>
            <div class="reel-action-btn" onclick="event.stopPropagation();window.openReelComments('${reelId}')">
              <i class="fa-regular fa-comment"></i>
              <span class="comments-count">${(reel.comments||[]).length}</span>
            </div>
            <div class="reel-action-btn" onclick="event.stopPropagation();window.openShareModal('${reelId}','reel')">
              <i class="fa-regular fa-paper-plane"></i>
              <span>Share</span>
            </div>
            <div class="reel-action-btn vb-reel-offline-action" data-vb-ol-btn="reel:${reelId}" onclick="event.stopPropagation();window.vbOffline && window.vbOffline.handleButtonClick('reel','${reelId}')">
              <i class="fa-solid fa-cloud-arrow-down"></i>
              <span>Offline</span>
            </div>
            ${isMyReel?`
              <div class="reel-action-btn" onclick="event.stopPropagation();window.askDeleteReel('${reelId}')" style="margin-top:6px;color:#ff6b6b;">
                <i class="fa-solid fa-trash-can" style="font-size:20px;"></i>
              </div>`:
              `<div class="reel-action-btn" onclick="event.stopPropagation();window.reportReel('${reelId}','${reel.uid}')" style="color:#fff;">
                <i class="fa-solid fa-flag" style="font-size:20px;"></i>
              </div>`}
          </div>
        </div>
      </div>`;
    container.appendChild(div);
    const vidWrap=div.querySelector('.reel-video-wrapper');
    const vid=div.querySelector('.reel-video');
    const volInd=div.querySelector('.reel-volume-indicator');
    const likeBtn=div.querySelector('.like-btn-wrap');
    let lastTap=0;
    let tapTimeout;
    vidWrap.addEventListener('click',(e)=>{
      if(e.target.closest('.reel-actions')||e.target.closest('.reel-user')||e.target.closest('.reel-follow-btn')) return;
      const now=Date.now();
      if(now-lastTap<300){
        clearTimeout(tapTimeout);
        const isCurrentlyLiked=likeBtn.querySelector('i').classList.contains('fa-solid');
        const r=vidWrap.getBoundingClientRect();
        const h=document.createElement('div');
        h.className='like-animation';
        h.innerHTML=`<svg viewBox="0 0 24 24" fill="#ef4444" xmlns="http://www.w3.org/2000/svg"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>`;
        h.style.left=(e.clientX-r.left)+'px';
        h.style.top=(e.clientY-r.top)+'px';
        h.style.position='absolute';
        vidWrap.appendChild(h);
        setTimeout(()=>h.remove(),600);
        if(!isCurrentlyLiked) window.toggleReelLike(reelId,likeBtn);
      }else{
        tapTimeout=setTimeout(()=>{
          window.isReelsMuted=!window.isReelsMuted;
          vid.muted=window.isReelsMuted;
          volInd.innerHTML=window.isReelsMuted?'<i class="fas fa-volume-mute"></i>':'<i class="fas fa-volume-up"></i>';
          volInd.classList.add('show');
          setTimeout(()=>volInd.classList.remove('show'),1000);
        },300);
      }
      lastTap=now;
    });
    if(window.reelObserver) window.reelObserver.observe(div);
    if(window.vbOffline) window.vbOffline.refreshAllButtons();
  };
  if(window.reelObserver) window.reelObserver.disconnect();
  window.reelObserver=new IntersectionObserver((entries)=>{
    entries.forEach(entry=>{
      const v=entry.target.querySelector('video');
      if(entry.isIntersecting){
        if(v){
          v.muted=window.isReelsMuted;
          window.vbStopAllMedia(v, { keepMutedVideos: false });
          const soundBtn=entry.target.querySelector('.reel-sound-toggle');
          if(soundBtn) soundBtn.innerHTML=window.isReelsMuted?'<i class="fas fa-volume-mute"></i>':'<i class="fas fa-volume-up"></i>';
          const rawUrl = v.dataset.streamSrc || v.getAttribute('src') || '';
          const mKey = v.dataset.vbMediaKey || '';
          if(rawUrl && window.vbVideoCache){
            window.vbVideoCache.attachAndPlay(v, rawUrl, {
              mediaKey: mKey,
              isReel: true,
              autoCacheDelayMs: 900,
              onPlayingFallbackMute: () => { window.isReelsMuted = false; }
            });
          } else if(v.paused){
            v.play().catch(()=>{
              v.muted=true;
              window.isReelsMuted=false;
              v.play().catch(()=>{});
            });
          }
          // Render ahead when user is within 2 items of the end so prefetch always has targets
          const nextEl1 = entry.target.nextElementSibling;
          const nextEl2 = nextEl1 ? nextEl1.nextElementSibling : null;
          if(!nextEl1 || !nextEl2){
            renderNextReel().then(() => {
              const p1 = entry.target.nextElementSibling;
              const p2 = p1 ? p1.nextElementSibling : null;
              const urls = [p1, p2]
                .map(el => el?.querySelector('video.reel-video'))
                .filter(Boolean)
                .map(nv => nv.dataset.streamSrc || nv.getAttribute('src') || '')
                .filter(Boolean);
              if(urls.length && window.vbVideoCache) window.vbVideoCache.prefetchSequence(urls);
            });
          } else {
            const nextUrls = [nextEl1, nextEl2]
              .map(el => el?.querySelector('video.reel-video'))
              .filter(Boolean)
              .map(nv => nv.dataset.streamSrc || nv.getAttribute('src') || '')
              .filter(Boolean);
            if(nextUrls.length && window.vbVideoCache){
              window.vbVideoCache.prefetchSequence(nextUrls);
            }
          }
        }
      }else{
        if(v){
          if(v._vbCacheWarmTimer){ clearTimeout(v._vbCacheWarmTimer); v._vbCacheWarmTimer = null; }
          if(!v.paused){ v.pause(); v.currentTime=0; }
        }
      }
    });
  },{root:container,threshold:0.65});
  await renderNextReel();
  await renderNextReel();
  await renderNextReel();
  if(targetReelId){ const targetEl=document.getElementById('reel-item-'+targetReelId); if(targetEl) targetEl.scrollIntoView({block:'start',behavior:'auto'}); }
};

window.reportReel = (reelId, ownerUid) => openReportModal('reel', reelId, ownerUid);

window.askDeleteReel = (reelId) => {
  window.openProConfirm("Delete this Reel?",async()=>{
    document.getElementById('global-loader').classList.remove('hidden');
    try{
      await deleteDoc(doc(db,"reels",reelId));
      window.showToast("Reel Deleted!");
      window.allReelsGlobal=window.allReelsGlobal.filter(r=>r.id!==reelId);
      window.loadReels();
    }catch(e){ window.showToast("Failed to delete Reel."); }
    document.getElementById('global-loader').classList.add('hidden');
  });
};

window.toggleReelSound = (button) => {
  window.isReelsMuted=!window.isReelsMuted;
  document.querySelectorAll('.reel-video').forEach(v=>{v.muted=window.isReelsMuted;if(!window.isReelsMuted) v.play().catch(()=>{});});
  document.querySelectorAll('.reel-sound-toggle').forEach(b=>b.innerHTML=window.isReelsMuted?'<i class="fas fa-volume-mute"></i>':'<i class="fas fa-volume-up"></i>');
  const icon=window.isReelsMuted?'fa-volume-mute':'fa-volume-up';
  const wrap=button.closest('.reel-video-wrapper');const indicator=wrap?.querySelector('.reel-volume-indicator');if(indicator){indicator.innerHTML=`<i class="fas ${icon}"></i>`;indicator.classList.add('show');setTimeout(()=>indicator.classList.remove('show'),800);}
};

const _vbReelLikeLocks = new Set();
window.toggleReelLike = (reelId, btnElement) => {
  const me = auth.currentUser;
  if(!me || !reelId) return;
  if(_vbReelLikeLocks.has(reelId)) return;
  const reel = (window.allReelsGlobal || []).find(r => r.id === reelId);
  const domLiked = !!btnElement?.querySelector?.('i')?.classList?.contains('fa-solid');
  const wasLiked = reel
    ? (Array.isArray(reel.likes) && reel.likes.includes(me.uid))
    : domLiked;
  const nowLiked = !wasLiked;

  const paintReelHeart = (liked) => {
    const cnt = reel && Array.isArray(reel.likes) ? reel.likes.length : null;
    document.querySelectorAll(`.reel-item[data-reel-id="${reelId}"] .like-btn-wrap, #reel-item-${reelId} .like-btn-wrap`).forEach(wrap => {
      const ic = wrap.querySelector('i');
      const sp = wrap.querySelector('.likes-count');
      if(ic){
        ic.className = liked ? 'fa-solid fa-heart' : 'fa-regular fa-heart';
        ic.style.color = liked ? '#ef4444' : '#fff';
        if(liked){
          ic.style.transform = 'scale(1.3)';
          setTimeout(() => { ic.style.transform = 'scale(1)'; }, 150);
        }
      }
      if(sp){
        const fallback = Math.max(0, (parseInt(sp.innerText, 10) || 0) + (liked ? 1 : -1));
        sp.innerText = cnt !== null ? String(cnt) : String(fallback);
      }
    });
  };

  if(reel){
    if(!Array.isArray(reel.likes)) reel.likes = [];
    reel.likes = nowLiked
      ? [...new Set([...reel.likes, me.uid])]
      : reel.likes.filter(u => u !== me.uid);
  }
  paintReelHeart(nowLiked);
  _vbReelLikeLocks.add(reelId);

  const reelRef = doc(db, "reels", reelId);
  const req = nowLiked
    ? updateDoc(reelRef, { likes: arrayUnion(me.uid) })
    : updateDoc(reelRef, { likes: arrayRemove(me.uid) });
  req.catch((err) => {
    console.error('Reel like save failed:', err);
    if(reel){
      reel.likes = wasLiked
        ? [...new Set([...reel.likes, me.uid])]
        : reel.likes.filter(u => u !== me.uid);
    }
    paintReelHeart(wasLiked);
    showToast('Could not save reel like. Check internet and retry.');
  }).finally(() => {
    _vbReelLikeLocks.delete(reelId);
  });
};

window.toggleReelFollow = (targetUid,btnElement) => {
  if(!auth.currentUser) return;
  const isCurrentlyFollowing=btnElement.innerText==='Following';
  if(isCurrentlyFollowing){
    btnElement.innerText='Follow';
    btnElement.style.background='transparent';
  }else{
    btnElement.innerText='Following';
    btnElement.style.background='rgba(255,255,255,.2)';
  }
  if(window.toggleFollow) window.toggleFollow(targetUid,isCurrentlyFollowing).catch(()=>{});
};

window.openReelComments = async (reelId) => {
  window.currentReelId=reelId;
  document.getElementById('reel-comments-modal').classList.remove('hidden');
  const l=document.getElementById('reel-comments-list');
  l.innerHTML='<div class="spinner" style="margin:20px auto;"></div>';
  const rSnap=await getDoc(doc(db,"reels",reelId));
  const rData=rSnap.exists()?rSnap.data():null;
  l.innerHTML='';
  if(!rData){
    l.innerHTML='<div style="text-align:center;padding:20px;color:#8892a6;">Reel is no longer available.</div>';
    return;
  }
  if(rData.comments && rData.comments.length>0){
    for(let c of rData.comments){
      const u = await window.vbEnsureUserLoaded(c.uid);
      const d=document.createElement('div');
      d.style.cssText='display:flex;gap:12px;margin-bottom:16px;';
      d.innerHTML=`<img src="${u.avatar}" style="width:38px;height:38px;border-radius:50%;object-fit:cover;flex-shrink:0;">
        <div style="flex:1;min-width:0;"><div style="font-size:13px;overflow-wrap:anywhere;"><strong>${vbEsc(u.name)}</strong> <span>${vbEsc(c.text)}</span></div>${auth.currentUser&&c.uid===auth.currentUser.uid?`<button onclick="window.deleteOwnReelComment('${reelId}',${JSON.stringify(c.timestamp)})" style="margin-top:5px;border:0;background:transparent;color:#ef4444;font-weight:700;padding:3px 0;cursor:pointer;">Delete</button>`:''}</div>`;
      l.appendChild(d);
    }
  }else{
    l.innerHTML='<div style="text-align:center;padding:20px;color:#8892a6;">No comments yet.</div>';
  }
};


window.deleteOwnReelComment=async(reelId,timestamp)=>{
  if(!auth.currentUser)return;
  try{const ref=doc(db,'reels',reelId);const snap=await getDoc(ref);if(!snap.exists())return;const comments=snap.data().comments||[];const target=comments.find(c=>c.uid===auth.currentUser.uid&&c.timestamp===timestamp);if(!target)return;await updateDoc(ref,{comments:arrayRemove(target)});window.openReelComments(reelId);window.showToast('Comment deleted');}catch(e){window.showToast('Could not delete comment');}
};

window.postReelComment = async () => {
  const t=document.getElementById('new-reel-comment-text').value.trim();
  if(!t||!window.currentReelId||!auth.currentUser) return;
  const newComment={uid:auth.currentUser.uid,text:t,timestamp:Date.now()};
  await updateDoc(doc(db,"reels",window.currentReelId),{comments:arrayUnion(newComment)});
  document.getElementById('new-reel-comment-text').value='';
  window.openReelComments(window.currentReelId);
};

// ==========================================
// DRAFT CAPTION
// ==========================================
window.addEventListener('beforeunload',function(e){
  const captionInput=document.getElementById('upload-caption');
  if(captionInput && captionInput.value.trim()!==''){
    localStorage.setItem('golpo_draft_caption',captionInput.value);
  }
  if(typeof window.vbHasActiveUploads === 'function' && window.vbHasActiveUploads()){
    e.preventDefault();
    e.returnValue='Your media is uploading! Are you sure you want to leave?';
    return e.returnValue;
  }
});

window.addEventListener('load',function(){
  const savedCaption=localStorage.getItem('golpo_draft_caption');
  if(savedCaption){
    const captionInput=document.getElementById('upload-caption');
    if(captionInput) captionInput.value=savedCaption;
    localStorage.removeItem('golpo_draft_caption');
  }
  // Smooth Enter-key submit for Chat, Comments, Reel Comments, and Auth
  document.getElementById('chat-input')?.addEventListener('keydown', (e)=>{ if(e.key==='Enter'){ e.preventDefault(); window.sendChatMessage(); } });
  document.getElementById('new-comment-text')?.addEventListener('keydown', (e)=>{ if(e.key==='Enter'){ e.preventDefault(); document.getElementById('post-comment-btn')?.click(); } });
  document.getElementById('new-reel-comment-text')?.addEventListener('keydown', (e)=>{ if(e.key==='Enter'){ e.preventDefault(); window.postReelComment(); } });
  document.getElementById('auth-password')?.addEventListener('keydown', (e)=>{ if(e.key==='Enter'){ e.preventDefault(); document.getElementById('auth-btn')?.click(); } });
});

// ==========================================
// ULTRA WALLET & DAILY BONUS MODULE
// ==========================================
(function initUltraWalletModule() {
// =======================================================
// INSTANT EXECUTION (ZERO-DELAY LOGIC & FIREBASE)
// =======================================================


const CFG = { DAILY_LIMIT: 1000, POT_REWARD: 50, STORY_REWARD: 10, LOGIN_REWARD: 10, POT_SEC: 120 };
let uState = { wallet: 0, daily: 0, lastDate: '' };
let potProgress = 0, lastActive = Date.now(), potInterval = null;

// Wallet UI Controls (Full-Screen Native Style)
window.openUltraWallet = () => {
    if(typeof window.vbStopAllMedia === 'function') window.vbStopAllMedia(null);
    window.updatePremiumWalletUI();
    document.getElementById('ultra-wallet-page').classList.add('show');
    window.switchUwTab('dash');
    if(typeof window.vbLoadCreatorMilestones === 'function') window.vbLoadCreatorMilestones();
    if(typeof window.vbStartMilestoneTicker === 'function') window.vbStartMilestoneTicker();
    if(typeof window.vbSyncNativeLayerLock === 'function') window.vbSyncNativeLayerLock();
};

window.closeUltraWallet = () => {
    document.getElementById('ultra-wallet-page').classList.remove('show');
    if(typeof window.vbStopMilestoneTicker === 'function') window.vbStopMilestoneTicker();
    if(typeof window.vbSyncNativeLayerLock === 'function') window.vbSyncNativeLayerLock();
};

window.switchUwTab = (tabName) => {
    document.querySelectorAll('.uw-pill').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.uw-tab-content').forEach(c => c.classList.remove('active'));
    
    document.getElementById(`pill-${tabName}`).classList.add('active');
    document.getElementById(`uw-tab-${tabName}`).classList.add('active');
    
    // Show/Hide Fixed Withdraw Button
    document.getElementById('uw-withdraw-box').style.display = (tabName === 'dash') ? 'block' : 'none';
    
    if (tabName === 'history') window.loadHistory();
};

window.updatePremiumWalletUI = () => {
    const today = new Date().toDateString();
    const safeWallet = vbToNum(uState.wallet, 0);
    const safeDaily = (uState.lastDate === today) ? vbToNum(uState.daily, 0) : 0;
    const balEl = document.getElementById('pw-balance');
    const inrEl = document.getElementById('pw-inr');
    const dayEl = document.getElementById('pw-daily');
    if(balEl) balEl.innerText = safeWallet.toLocaleString();
    if(inrEl) inrEl.innerText = (safeWallet / 100).toFixed(2);
    if(dayEl) dayEl.innerText = safeDaily.toLocaleString();
};

// TRANSACTION LOGGER (awaited + visible status)
async function logTransaction(title, amount, type, extra = {}) {
    const user = auth.currentUser;
    if(!user) return null;
    try{
        return await addDoc(collection(db, `users/${user.uid}/transactions`), {
            title: title,
            amount: Number(amount || 0),
            type: type,
            status: extra.status || 'Paid',
            ...(extra.adVerified === false ? { adVerified: false } : {}),
            timestamp: Date.now()
        });
    }catch(e){
        console.error('Transaction history write failed:', e);
        return null;
    }
}

// Live wallet sync helpers (supports both number & numeric string walletBalance safely!)
window.vbSyncWalletBalance = (newWalletBalance) => {
    uState.wallet = vbToNum(newWalletBalance, 0);
    window.updatePremiumWalletUI();
};
window.vbGetDailyCoinStats = () => {
    const today = new Date().toDateString();
    const daily = (uState.lastDate === today) ? vbToNum(uState.daily, 0) : 0;
    return { daily, limit: CFG.DAILY_LIMIT, lastDate: uState.lastDate, reachedMax: daily >= CFG.DAILY_LIMIT };
};
window.vbSyncWalletFromUserDoc = (d) => {
    if(!d) return;
    if(d.walletBalance !== undefined && d.walletBalance !== null && d.walletBalance !== ''){
        const wb = Number(d.walletBalance);
        if(Number.isFinite(wb)) uState.wallet = wb;
    }
    if(d.dailyEarned !== undefined && d.dailyEarned !== null && d.dailyEarned !== ''){
        const de = Number(d.dailyEarned);
        if(Number.isFinite(de)) uState.daily = de;
    }
    if(typeof d.lastEarnDate === 'string') uState.lastDate = d.lastEarnDate;
    window.updatePremiumWalletUI();
};

// COIN ADDER (String-safe atomic increment() + awaited Transaction History write)
window.addGolpoCoins = async (amount, reason, bypassDailyCap = false, meta = {}) => {
    const user = auth.currentUser;
    if (!user) return false;
    const today = new Date().toDateString();

    if (uState.lastDate !== today) uState.daily = 0;
    let creditAmount = vbToNum(amount, 0);
    if (creditAmount <= 0) return false;

    if (!bypassDailyCap) {
        if (vbToNum(uState.daily, 0) >= CFG.DAILY_LIMIT) {
            window.showToast("⚠️ Daily limit reached (1,000 Coins)!");
            return false;
        }
        if (vbToNum(uState.daily, 0) + creditAmount > CFG.DAILY_LIMIT) {
            creditAmount = CFG.DAILY_LIMIT - vbToNum(uState.daily, 0);
        }
    }

    const prevWallet = vbToNum(uState.wallet, 0);
    const prevDaily = vbToNum(uState.daily, 0);
    const prevDate = uState.lastDate;
    uState.wallet = prevWallet + creditAmount;
    if (!bypassDailyCap) {
        uState.daily = prevDaily + creditAmount;
        uState.lastDate = today;
    }
    window.updatePremiumWalletUI();

    try {
        const userRef = doc(db, "users", user.uid);
        const cachedDoc = (_vbOwnDocCache.uid === user.uid && _vbOwnDocCache.data) ? _vbOwnDocCache.data : null;
        const rawWalletIsString = cachedDoc && typeof cachedDoc.walletBalance === 'string';
        const rawDailyIsString = cachedDoc && typeof cachedDoc.dailyEarned === 'string';

        if (rawWalletIsString || rawDailyIsString) {
            // Firestore increment() overwrites non-number fields! Safely convert string -> number first.
            const freshSnap = await getDoc(userRef);
            const fd = freshSnap.exists() ? (freshSnap.data() || {}) : {};
            const baseW = vbToNum(fd.walletBalance, 0);
            const baseD = (fd.lastEarnDate === today) ? vbToNum(fd.dailyEarned, 0) : 0;
            const payload = { walletBalance: baseW + creditAmount };
            if (!bypassDailyCap) {
                payload.dailyEarned = baseD + creditAmount;
                payload.lastEarnDate = today;
            }
            await updateDoc(userRef, payload);
            uState.wallet = payload.walletBalance;
            if (!bypassDailyCap) uState.daily = payload.dailyEarned;
            window.updatePremiumWalletUI();
        } else {
            const payload = { walletBalance: increment(creditAmount) };
            if (!bypassDailyCap) {
                payload.dailyEarned = (prevDate === today) ? increment(creditAmount) : creditAmount;
                payload.lastEarnDate = today;
            }
            await updateDoc(userRef, payload);
        }
        if (_vbOwnDocCache && _vbOwnDocCache.uid === user.uid && _vbOwnDocCache.data) {
            _vbOwnDocCache.data.walletBalance = uState.wallet;
            if (!bypassDailyCap) {
                _vbOwnDocCache.data.dailyEarned = uState.daily;
                _vbOwnDocCache.data.lastEarnDate = today;
            }
            _vbOwnDocCache.ts = Date.now();
        }
        await logTransaction(reason, creditAmount, 'earn', meta);
        window.showToast(`🎉 +${creditAmount} Coins (${reason})`);
        return true;
    } catch (e) {
        console.error('addGolpoCoins failed:', e);
        uState.wallet = prevWallet;
        uState.daily = prevDaily;
        uState.lastDate = prevDate;
        window.updatePremiumWalletUI();
        window.showToast('⚠️ Could not credit coins. Check internet & retry.');
        return false;
    }
};

// WITHDRAWAL SYSTEM — KYC, one active request, pending balance deduction
window.requestWithdraw = async () => {
    const user = auth.currentUser;
    if (!user) return;
    if (uState.wallet < 500) {
        window.showToast("Minimum withdrawal is 500 Coins (₹5).");
        return;
    }
    try {
        const activeQ = query(collection(db, "withdraw_requests"), where("uid", "==", user.uid), where("status", "in", ["Pending", "In Progress"]));
        const activeSnap = await getDocs(activeQ);
        if (!activeSnap.empty) {
            window.showToast("You already have a withdrawal pending review.");
            return;
        }
        document.getElementById('withdraw-kyc-modal').classList.remove('hidden');
    } catch (e) {
        console.error(e);
        window.showToast("Could not check withdrawal status. Please try again.");
    }
};

document.getElementById('withdraw-kyc-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const user = auth.currentUser;
    if (!user) return;
    const fullName = document.getElementById('withdraw-fullname').value.trim();
    const phone = document.getElementById('withdraw-phone')?.value?.trim() || '';
    const whatsapp = document.getElementById('withdraw-whatsapp')?.value?.trim() || '';
    if (!fullName || !phone || !whatsapp) return window.showToast('Please complete all KYC fields.');
    const submitBtn = event.currentTarget.querySelector('button[type="submit"]');
    submitBtn.disabled = true;
    const requestAmount = uState.wallet;
    const inrValue = (requestAmount / 100).toFixed(2);
    try {
        const activeQ = query(collection(db, "withdraw_requests"), where("uid", "==", user.uid), where("status", "in", ["Pending", "In Progress"]));
        const activeSnap = await getDocs(activeQ);
        if (!activeSnap.empty) throw new Error('ACTIVE_REQUEST');
        const txRef = await addDoc(collection(db, `users/${user.uid}/transactions`), {
            title: "Withdrawal Request", amount: requestAmount, type: 'spend', status: 'Pending', timestamp: Date.now()
        });
        const reqRef = await addDoc(collection(db, "withdraw_requests"), {
            uid: user.uid, fullName, phone, whatsapp, amountCoins: requestAmount,
            amountINR: inrValue, status: 'Pending', transactionId: txRef.id, timestamp: Date.now()
        });
        uState.wallet = Math.max(0, uState.wallet - requestAmount);
        await updateDoc(doc(db, "users", user.uid), { walletBalance: uState.wallet });
        document.getElementById('withdraw-kyc-modal').classList.add('hidden');
        document.getElementById('withdraw-success-modal').classList.remove('hidden');
        document.getElementById('withdraw-kyc-form').reset();
        window.updatePremiumWalletUI();
        window.switchUwTab('history');
        setTimeout(() => document.getElementById('withdraw-success-modal').classList.add('hidden'), 3000);
        window.showToast('Withdrawal request sent to Admin.');
    } catch (error) {
        console.error(error);
        window.showToast(error.message === 'ACTIVE_REQUEST' ? 'A withdrawal is already pending.' : 'Failed to submit request. Please try again.');
    } finally { submitBtn.disabled = false; }
});

// REAL-TIME WALLET HISTORY (onSnapshot — updates instantly on every coin or withdrawal!)
let _vbHistoryUnsub = null;
let _vbHistoryUid = null;
window._vbStopHistoryListener = () => {
    if(_vbHistoryUnsub){ try{ _vbHistoryUnsub(); }catch(e){} _vbHistoryUnsub = null; }
    _vbHistoryUid = null;
};

function renderHistoryDocs(docs){
    const container = document.getElementById('history-list-container');
    if(!container) return;
    if(!docs || !docs.length){
        container.innerHTML = '<p style="text-align:center; color:#94a3b8; padding:30px; font-weight:600;">No transactions yet.</p>';
        return;
    }
    const sorted = [...docs].sort((a, b) => Number(b.timestamp || 0) - Number(a.timestamp || 0));
    container.innerHTML = sorted.map(data => {
        const isEarn = data.type === 'earn';
        const statusText = data.status || '';
        const isPaidSt = (statusText === 'Verified' || statusText === 'Paid');
        const isProcSt = (statusText === 'Processing' || statusText === 'In Progress');
        const isRejSt = (statusText === 'Rejected');
        const statusColor = isPaidSt ? '#059669' : (isRejSt ? '#dc2626' : (isProcSt ? '#2563eb' : '#d97706'));
        const statusLabel = isPaidSt ? '✓ Paid' : (isRejSt ? '✕ Rejected (Refunded)' : (isProcSt ? '● Processing' : '● Pending'));
        const dateStr = data.timestamp ? new Date(Number(data.timestamp)).toLocaleString('en-US') : '';
        return `
            <div class="uw-history-item">
                <div class="uw-h-left">
                    <div class="uw-h-icon ${isEarn ? 'earn' : 'spend'}">
                        <i class="fa-solid ${isEarn ? 'fa-arrow-down' : 'fa-arrow-up'}"></i>
                    </div>
                    <div>
                        <div class="uw-h-title">${vbEsc(data.title || 'Coin Activity')}</div>
                        <div class="uw-h-date">${vbEsc(dateStr)}</div>
                        ${statusText ? `<div style="font-size:11px;font-weight:700;color:${statusColor};margin-top:4px;">${statusLabel}</div>` : ''}
                    </div>
                </div>
                <div class="uw-h-amt ${isEarn ? 'earn' : 'spend'}">
                    ${isEarn ? '+' : '-'}${Number(data.amount || 0).toLocaleString()}
                </div>
            </div>`;
    }).join('');
}

window.loadHistory = (forceRestart = false) => {
    const user = auth.currentUser;
    const container = document.getElementById('history-list-container');
    if (!user || !container) return;
    if(_vbHistoryUnsub && _vbHistoryUid === user.uid && !forceRestart) return;
    window._vbStopHistoryListener();
    _vbHistoryUid = user.uid;
    container.innerHTML = '<div class="spinner" style="margin:20px auto;"></div>';
    try{
        const q = query(collection(db, `users/${user.uid}/transactions`), orderBy("timestamp", "desc"), limit(50));
        _vbHistoryUnsub = onSnapshot(q, (snap) => {
            renderHistoryDocs(snap.docs.map(d => d.data()));
        }, (err) => {
            console.warn('History orderBy fallback:', err);
            window._vbStopHistoryListener();
            _vbHistoryUid = user.uid;
            _vbHistoryUnsub = onSnapshot(query(collection(db, `users/${user.uid}/transactions`), limit(60)), (s2) => {
                renderHistoryDocs(s2.docs.map(d => d.data()));
            }, () => {
                container.innerHTML = '<p style="text-align:center; color:#ef4444; padding:20px;">Failed to load history.</p>';
            });
        });
    }catch(e){
        container.innerHTML = '<p style="text-align:center; color:#ef4444; padding:20px;">Failed to load history.</p>';
    }
};

// ACTIVITY WIDGET LOGIC
function startWidget() {
    const widgetEl = document.getElementById('premium-earning-widget');
    if (widgetEl) widgetEl.classList.remove('hidden');
    if (!window._vbWidgetEventsBound) {
        window._vbWidgetEventsBound = true;
        const markActive = () => { lastActive = Date.now(); };
        window.addEventListener('touchstart', markActive, { passive: true });
        window.addEventListener('scroll', markActive, { passive: true, capture: true });
    }
    if(potInterval) clearInterval(potInterval);
    potInterval = setInterval(() => {
        if (document.hidden) return;
        if (document.getElementById('maintenance-screen')?.classList.contains('show')) return;
        if (document.getElementById('offline-screen')?.classList.contains('show')) return;
        const ringEl = document.getElementById('premium-pot-ring');
        const timerEl = document.getElementById('premium-pot-timer');
        const today = new Date().toDateString();
        if (uState.lastDate === today && vbToNum(uState.daily, 0) >= CFG.DAILY_LIMIT) {
            if (ringEl) ringEl.style.background = 'conic-gradient(#10b981 100%, transparent 100%)';
            if (timerEl) timerEl.innerText = 'MAX';
            return;
        }
        if (Date.now() - lastActive > 30000) return;
        potProgress++;
        let pct = Math.min((potProgress / CFG.POT_SEC) * 100, 100);
        if (ringEl) ringEl.style.background = `conic-gradient(#f59e0b ${pct}%, transparent ${pct}%)`;
        if (timerEl) timerEl.innerText = Math.round(pct) + '%';

        if (potProgress >= CFG.POT_SEC) {
            potProgress = 0;
            window.addGolpoCoins(CFG.POT_REWARD, "Activity Reward");
            if (ringEl) ringEl.style.background = `conic-gradient(#f59e0b 0%, transparent 0%)`;
            if (timerEl) timerEl.innerText = '0%';
        }
    }, 1000);
}

// CHAIN CODE: Hook into Auth (No Delay)
auth.onAuthStateChanged(async (user) => {
    if (user) {
        const uDataInit = await window.vbGetOwnUserData(user.uid);
        if(uDataInit) {
            window.vbSyncWalletFromUserDoc(uDataInit);
            const bonusDay=new Date().toLocaleDateString('en-CA');
            try{
                const dailySnap=await getDoc(doc(db,'users',user.uid,'daily_activity',bonusDay));
                const d=dailySnap.exists()?dailySnap.data():{};
                const status=document.getElementById('vb-daily-bonus-status');
                if(status) status.textContent=d.bonusClaimed?'✓ Daily bonus collected: 100 coins!':`${d.post?'✓':'○'} Post   ${d.reel?'✓':'○'} Reel   ${d.story?'✓':'○'} Story`;
            }catch(e){}
            startWidget();
            
            const today = new Date().toDateString();
            if(uState.lastDate !== today) {
                setTimeout(() => window.addGolpoCoins(CFG.LOGIN_REWARD, "Daily Login"), 1500);
            }
        }
    } else {
        document.getElementById('premium-earning-widget').classList.add('hidden');
        if(potInterval) clearInterval(potInterval);
    }
});

// CHAIN CODE: Profile Button Injection
const profileObserver = new MutationObserver(() => {
    const actionContainer = document.getElementById('profile-action-container');
    const editBtn = document.getElementById('edit-avatar-btn');
    if (actionContainer && editBtn && editBtn.style.display !== 'none' && !document.getElementById('btn-wallet-injected')) {
        const walletBtn = document.createElement('button');
        walletBtn.id = 'btn-wallet-injected';
        walletBtn.className = 'action-btn';
        walletBtn.style.background = 'linear-gradient(135deg, #1b1408, #3d2c10)';
        walletBtn.style.color = '#f7df85';
        walletBtn.style.border = '1px solid rgba(212,175,55,0.6)';
        walletBtn.innerHTML = '<i class="fa-solid fa-wallet"></i> My Wallet';
        walletBtn.onclick = () => window.openUltraWallet && window.openUltraWallet();
        actionContainer.insertBefore(walletBtn, actionContainer.firstChild);
    }
});
profileObserver.observe(document.body, { childList: true, subtree: true });

// DAILY CREATOR BONUS: one post + one reel + one story = 100 coins once per day.
window.vbRecordDailyUpload = async (type) => {
    const user=auth.currentUser;
    if(!user || !['post','reel','story'].includes(type)) return;
    const day=new Date().toLocaleDateString('en-CA');
    const ref=doc(db,'users',user.uid,'daily_activity',day);
    try{
        const snap=await getDoc(ref);
        const data=snap.exists()?snap.data():{};
        if(data.bonusClaimed) return;
        const updated={post:!!data.post,reel:!!data.reel,story:!!data.story,[type]:true,updatedAt:Date.now()};
        await setDoc(ref,updated,{merge:true});
        const complete=updated.post&&updated.reel&&updated.story;
        const status=document.getElementById('vb-daily-bonus-status');
        if(status) status.textContent=`${updated.post?'✓':'○'} Post   ${updated.reel?'✓':'○'} Reel   ${updated.story?'✓':'○'}`;
        if(complete){
            const awarded=window.addGolpoCoins?await window.addGolpoCoins(100,'Daily Creator Bonus'):false;
            if(awarded!==false){
                await setDoc(ref,{bonusClaimed:true,claimedAt:Date.now()},{merge:true});
                if(status)status.textContent='✓ Daily bonus collected: 100 coins!';
            }else if(status){status.textContent='✓ All 3 done! Watch Ad & Claim +100 🪙 below.';}
        }
    }catch(e){console.error('Daily creator bonus update failed',e);}
};
if(window.publishMedia){
    const originalPublish=window.publishMedia;
    window.publishMedia=async()=>{
        const type=window.upType;
        const result=await originalPublish();
        if(result===true){ await window.vbRecordDailyUpload(type); if(typeof window.vbRecordWeeklyMission==="function") await window.vbRecordWeeklyMission(type); }
        return result;
    };
}

// =======================================================
// ADMIN PANEL INJECTION (Real-Time Withdrawals)
// =======================================================
const adminObserver = new MutationObserver(() => {
    const adminTabs = document.querySelector('#admin-panel-page > div[style*="display:flex;flex-wrap:wrap;gap:10px"]');
    
    if (adminTabs && !document.getElementById('btn-admin-withdrawals')) {
        const btn = document.createElement('button');
        btn.id = 'btn-admin-withdrawals';
        btn.className = 'action-btn';
        btn.innerHTML = '<i class="fa-solid fa-money-bill-transfer"></i> Withdrawals';
        btn.onclick = () => { window.showAdminSection('withdrawals'); };
        adminTabs.appendChild(btn);
        
        const sec = document.createElement('div');
        sec.id = 'admin-sec-withdrawals';
        sec.className = 'admin-sec';
        sec.style.display = 'none';
        sec.style.padding = '16px';
        sec.innerHTML = '<div id="admin-withdrawals-list"><div class="spinner" style="margin:20px auto;"></div></div>';
        document.getElementById('admin-panel-page').appendChild(sec);
        
        if(window.showAdminSection) {
            const origShow = window.showAdminSection;
            window.showAdminSection = (s) => {
                origShow(s); 
                document.getElementById('admin-sec-withdrawals').style.display = (s === 'withdrawals') ? 'block' : 'none';
                if(s === 'withdrawals') {
                    document.getElementById('btn-admin-withdrawals').classList.add('primary');
                    window.loadAdminWithdrawals();
                } else {
                    document.getElementById('btn-admin-withdrawals').classList.remove('primary');
                }
            };
        }
    }
});
adminObserver.observe(document.body, { childList: true, subtree: true });

window.loadAdminWithdrawals = async () => {
    const container = document.getElementById('admin-withdrawals-list');
    if (!container) return;
    container.innerHTML = '<div class="spinner" style="margin:20px auto;"></div>';
    try {
        const q = query(collection(db, "withdraw_requests"), orderBy("timestamp", "desc"));
        const snap = await getDocs(q);
        container.innerHTML = '';
        if (snap.empty) {
            container.innerHTML = '<p style="text-align:center;color:#8892a6;padding:20px;">No withdrawal requests.</p>';
            return;
        }
        for (const docSnap of snap.docs) {
            const data = docSnap.data();
            const dateStr = new Date(data.timestamp).toLocaleString();
            const status = data.status || 'Pending';
            const card = document.createElement('div');
            card.style.cssText = 'background:#fff;border-radius:14px;padding:16px;border:1px solid #eef2f7;margin-bottom:12px;';
            const safe = v => String(v || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
            card.innerHTML = `<div style="font-weight:800;font-size:15px;color:#0f172a;">${safe(data.fullName || 'Unknown User')}</div>
              <div style="font-size:12px;color:#64748b;margin-top:5px;">Phone: ${safe(data.phone)} · WhatsApp: ${safe(data.whatsapp)}</div>
              <div style="font-size:13px;font-weight:700;color:#334155;margin-top:8px;">${safe(data.amountCoins)} Coins · ₹${safe(data.amountINR)}</div>
              <div style="font-size:11px;color:#64748b;margin-top:4px;">${safe(dateStr)}</div>
              <div style="font-size:12px;font-weight:800;margin-top:8px;color:${status === 'Verified' ? '#059669' : status === 'Rejected' ? '#dc2626' : '#d97706'};">Status: ${safe(status)}</div>
              <div style="display:flex;gap:8px;margin-top:12px;"></div>`;
            const actions = card.querySelector('div[style*="display:flex"]');
            if (status === 'Pending' || status === 'In Progress') {
                const verify = document.createElement('button');
                verify.className = 'action-btn'; verify.style.cssText = 'flex:1;background:#059669;color:white;border:0;'; verify.textContent = 'Verify / Mark Paid';
                verify.onclick = () => window.resolveWithdrawal(docSnap.id, data, 'Verified');
                const reject = document.createElement('button');
                reject.className = 'action-btn'; reject.style.cssText = 'flex:1;background:#dc2626;color:white;border:0;'; reject.textContent = 'Reject & Refund';
                reject.onclick = () => window.resolveWithdrawal(docSnap.id, data, 'Rejected');
                actions.append(verify, reject);
            }
            container.appendChild(card);
        }
    } catch (e) {
        console.error(e);
        container.innerHTML = '<p style="text-align:center;color:#ef4444;">Failed to load withdrawal requests.</p>';
    }
};

window.resolveWithdrawal = async (requestId, data, newStatus) => {
    try {
        const requestRef = doc(db, 'withdraw_requests', requestId);
        const fresh = await getDoc(requestRef);
        if (!fresh.exists() || !['Pending','In Progress'].includes(fresh.data().status || 'Pending')) {
            window.showToast('This request has already been processed.');
            return window.loadAdminWithdrawals();
        }
        await updateDoc(requestRef, { status: newStatus, resolvedAt: Date.now() });
        const txId = data.transactionId;
        if (txId) await updateDoc(doc(db, `users/${data.uid}/transactions`, txId), { status: newStatus });
        if (newStatus === 'Rejected') {
            const userRef = doc(db, 'users', data.uid);
            const userSnap = await getDoc(userRef);
            if (userSnap.exists()) {
                const balance = Number(userSnap.data().walletBalance || 0) + Number(data.amountCoins || 0);
                await updateDoc(userRef, { walletBalance: balance });
                await addDoc(collection(db, `users/${data.uid}/transactions`), {
                    title: 'Withdrawal Refund', amount: Number(data.amountCoins || 0), type: 'earn', status: 'Rejected', timestamp: Date.now()
                });
            }
        }
        window.showToast(newStatus === 'Verified' ? 'Withdrawal marked as paid.' : 'Request rejected and balance refunded.');
        window.loadAdminWithdrawals();
    } catch (e) {
        console.error(e);
        window.showToast('Could not update withdrawal status.');
    }
};
})();

// ==========================================
// VERIFICATION BADGE MODULE
// ==========================================
(function initVerificationModule() {


// Helper: Get Badge HTML based on status
window.getVerificationBadgeHTML = (status) => {
    if (status === 'blue') return `<i class="fa-solid fa-check ver-badge badge-blue" title="Blue Verified"></i>`;
    if (status === 'white') return `<i class="fa-solid fa-check ver-badge badge-white" title="White Verified"></i>`;
    return '';
};

// 1. DYNAMIC BADGE INJECTION (Runs automatically to attach badges to UI)
setInterval(() => {
    if(document.hidden || !window.allUsers) return;
    if(document.getElementById('reels-page')?.classList.contains('active')) return;

    // A. Posts in Feed
    document.querySelectorAll('.post-card').forEach(card => {
        const pid = card.getAttribute('data-post-id');
        const post = window.allPosts?.find(p => p.id === pid);
        if(post) {
            const u = window.allUsers.find(x => x.uid === post.uid);
            if(u && u.verificationStatus && u.verificationStatus !== 'none') {
                const nameSpan = card.querySelector('.post-user-info span');
                if(nameSpan && !nameSpan.querySelector('.ver-badge')) {
                    nameSpan.innerHTML += window.getVerificationBadgeHTML(u.verificationStatus);
                }
            }
        }
    });

    // B. Main Profile Page
    const profileName = document.getElementById('profile-name');
    if (profileName && window.currentProfileViewUid) {
        const u = window.allUsers.find(x => x.uid === window.currentProfileViewUid);
        if(u && u.verificationStatus && u.verificationStatus !== 'none') {
            if(!profileName.querySelector('.ver-badge')) {
                profileName.innerHTML += window.getVerificationBadgeHTML(u.verificationStatus);
            }
        }
    }

    // C. Top App Bar Chat Name
    const chatName = document.getElementById('chat-user-name');
    if(chatName && window.actChatU) {
        const u = window.allUsers.find(x => x.uid === window.actChatU);
        if(u && u.verificationStatus && u.verificationStatus !== 'none') {
            if(!chatName.querySelector('.ver-badge')) {
                chatName.innerHTML += window.getVerificationBadgeHTML(u.verificationStatus);
            }
        }
    }
}, 1500);

// 2. OPEN MODAL
window.openVerificationModal = () => {
    document.getElementById('verification-modal').classList.remove('hidden');
};

  // 3. APPLY FOR VERIFICATION LOGIC (Direct Firebase Check)
window.applyForVerification = async (type) => {
    const user = auth.currentUser;
    if(!user) {
        return window.showToast("⚠️ Please log in first!");
    }
    
    // Show loader
    document.getElementById('global-loader').classList.remove('hidden');

    try {
        // Fetch live user data directly from Firestore
        const userDocRef = doc(db, "users", user.uid);
        const userSnap = await getDoc(userDocRef);

        if(!userSnap.exists()) {
            document.getElementById('global-loader').classList.add('hidden');
            return window.showToast("⚠️ User data not found!");
        }

        const uData = userSnap.data();
        const followersCount = uData.followers ? uData.followers.length : 0;
        const postsCount = uData.postCount || 0;

        // Check verification eligibility
        if(type === 'white' && followersCount < 50) {
            document.getElementById('global-loader').classList.add('hidden');
            return window.showToast(`⚠️ White Tick requires at least 50 followers! (Current: ${followersCount})`);
        }
        if(type === 'blue' && (followersCount < 1000 || postsCount < 100)) {
            document.getElementById('global-loader').classList.add('hidden');
            return window.showToast(`⚠️ Blue Tick requires 1,000 followers and 100 posts!`);
        }

        // Check if a request is already pending
        const q = query(collection(db, "verification_requests"), where("uid", "==", user.uid), where("status", "==", "pending"));
        const snap = await getDocs(q);
        
        if(!snap.empty) {
            document.getElementById('global-loader').classList.add('hidden');
            return window.showToast("⏳ You already have a pending verification request!");
        }

        // Submit verification request to Firestore
        await addDoc(collection(db, "verification_requests"), {
            uid: user.uid,
            requestedType: type,
            status: 'pending',
            timestamp: Date.now()
        });

        document.getElementById('verification-modal').classList.add('hidden');
        window.showToast("✅ Verification Request Submitted!");

    } catch (e) {
        window.showToast("❌ Failed to submit request. Check your connection.");
        console.error("Verification Error: ", e);
    }
    
    // Hide loader
    document.getElementById('global-loader').classList.add('hidden');
};
     

// 4. MONTHLY LOGIN REWARD (Triggers on App Load)
auth.onAuthStateChanged(async (user) => {
    if (user) {
        try {
            const data = await window.vbGetOwnUserData(user.uid);
            if(data) {
                const vStatus = data.verificationStatus || 'none';
                
                // Format: "2026-10"
                const currentMonthStr = new Date().getFullYear() + '-' + (new Date().getMonth() + 1);
                
                if (vStatus === 'white' || vStatus === 'blue') {
                    if (data.lastVerificationRewardMonth !== currentMonthStr) {
                        setTimeout(() => {
                            window.showToast('🎁 Monthly Verified Bonus ready! Open Wallet → Bonus to Claim.');
                        }, 2500);
                    }
                }
            }
        } catch (e) { console.error("Monthly reward check failed."); }
    }
});

// 5. MENU INJECTION LOGIC (ZERO-DELAY)
const menuObserverVerify = new MutationObserver(() => {
    const menuContent = document.querySelector('#profile-menu-modal .modal-content');
    
    // Only inject if it's the current user's profile and the menu is open
    const editBtn = document.getElementById('edit-avatar-btn');
    if (menuContent && editBtn && editBtn.style.display !== 'none' && !document.getElementById('menu-btn-verify')) {
        
        // Find if user is already max verified
        const u = window.allUsers?.find(x => x.uid === auth.currentUser?.uid);
        if(u && (u.verificationStatus === 'blue')) return;

        const verifyBtnMenu = document.createElement('button');
        verifyBtnMenu.id = 'menu-btn-verify';
        verifyBtnMenu.className = 'modal-option-btn';
        verifyBtnMenu.innerHTML = '<i class="fa-solid fa-certificate" style="width:22px;"></i> Get Verified & Earn';
        
        verifyBtnMenu.onclick = () => {
            document.getElementById('profile-menu-modal').classList.add('hidden');
            setTimeout(() => {
                if(window.openVerificationModal) window.openVerificationModal();
            }, 100);
        };
        
        // Inject right after the "Menu" title so it's at the very top
        const titleNode = menuContent.querySelector('.modal-title');
        if (titleNode && titleNode.nextSibling) {
            menuContent.insertBefore(verifyBtnMenu, titleNode.nextSibling);
        } else {
            menuContent.appendChild(verifyBtnMenu);
        }
    }
});
menuObserverVerify.observe(document.body, { childList: true, subtree: true });

// 6. ADMIN PANEL INJECTION (Verifications Tab)
const adminObserverVeri = new MutationObserver(() => {
    const adminTabs = document.querySelector('#admin-panel-page > div[style*="display:flex;flex-wrap:wrap;gap:10px"]');
    
    if (adminTabs && !document.getElementById('btn-admin-verifications')) {
        const btn = document.createElement('button');
        btn.id = 'btn-admin-verifications';
        btn.className = 'action-btn';
        btn.innerHTML = '<i class="fa-solid fa-certificate"></i> Verifications';
        btn.onclick = () => { window.showAdminSection('verifications'); };
        adminTabs.appendChild(btn);
        
        const sec = document.createElement('div');
        sec.id = 'admin-sec-verifications';
        sec.className = 'admin-sec';
        sec.style.display = 'none';
        sec.style.padding = '16px';
        sec.innerHTML = '<div id="admin-verifications-list"><div class="spinner" style="margin:20px auto;"></div></div>';
        document.getElementById('admin-panel-page').appendChild(sec);
        
        if(window.showAdminSection) {
            const origShow = window.showAdminSection;
            window.showAdminSection = (s) => {
                origShow(s); 
                document.getElementById('admin-sec-verifications').style.display = (s === 'verifications') ? 'block' : 'none';
                if(s === 'verifications') {
                    document.getElementById('btn-admin-verifications').classList.add('primary');
                    window.loadAdminVerifications();
                } else {
                    document.getElementById('btn-admin-verifications').classList.remove('primary');
                }
            };
        }
    }
});
adminObserverVeri.observe(document.body, { childList: true, subtree: true });

// Admin Load Logic
window.loadAdminVerifications = async () => {
    const container = document.getElementById('admin-verifications-list');
    container.innerHTML = '<div class="spinner" style="margin:20px auto;"></div>';
    
    try {
        const q = query(collection(db, "verification_requests"), where("status", "==", "pending"));
        const snap = await getDocs(q);
        container.innerHTML = '';
        
        if (snap.empty) {
            container.innerHTML = '<p style="text-align:center; color:#8892a6; padding:20px;">No pending verification requests.</p>';
            return;
        }
        
        snap.forEach(async (docSnap) => {
            const data = docSnap.data();
            const reqId = docSnap.id;
            
            const uData = await window.vbEnsureUserLoaded(data.uid);
            if(!uData) return;
            
            const followersCnt = uData.followers ? uData.followers.length : 0;
            const postCnt = uData.postCount || 0;
            
            const isWhite = data.requestedType === 'white';
            const badgeIcon = isWhite 
                ? '<i class="fa-solid fa-check ver-badge badge-white"></i> White' 
                : '<i class="fa-solid fa-check ver-badge badge-blue"></i> Blue';

            container.innerHTML += `
                <div class="admin-veri-card">
                    <div style="display:flex; gap:12px; align-items:center;">
                        <img src="${uData.avatar}" style="width:44px; height:44px; border-radius:50%; object-fit:cover;">
                        <div>
                            <div style="font-weight:800; font-size:14px; color:#0f172a;">${vbEsc(uData.name)}</div>
                            <div style="font-size:11px; color:#64748b; font-weight:600;">Request: ${badgeIcon}</div>
                            <div style="font-size:10px; color:#10b981; margin-top:2px;">Followers: ${followersCnt} | Posts: ${postCnt}</div>
                        </div>
                    </div>
                    <div style="display:flex; gap:6px;">
                        <button style="background:#10b981; color:#fff; border:none; padding:8px 12px; border-radius:8px; cursor:pointer;" onclick="window.approveVerification('${reqId}', '${data.uid}', '${data.requestedType}')">Approve</button>
                        <button style="background:#ef4444; color:#fff; border:none; padding:8px 12px; border-radius:8px; cursor:pointer;" onclick="window.rejectVerification('${reqId}')">Reject</button>
                    </div>
                </div>
            `;
        });
    } catch (e) {
        container.innerHTML = '<p style="text-align:center; color:#ef4444;">Failed to load requests.</p>';
    }
};

window.approveVerification = async (reqId, uid, type) => {
    document.getElementById('global-loader').classList.remove('hidden');
    try {
        await updateDoc(doc(db, "verification_requests", reqId), { status: 'approved' });
        await updateDoc(doc(db, "users", uid), { verificationStatus: type });
        
        const u = window.allUsers.find(x => x.uid === uid);
        if(u) u.verificationStatus = type;

        window.showToast(`✅ ${type} Tick Approved!`);
        window.loadAdminVerifications();
    } catch (e) { window.showToast("❌ Error approving."); }
    document.getElementById('global-loader').classList.add('hidden');
};

window.rejectVerification = async (reqId) => {
    document.getElementById('global-loader').classList.remove('hidden');
    try {
        await updateDoc(doc(db, "verification_requests", reqId), { status: 'rejected' });
        window.showToast("❌ Request Rejected.");
        window.loadAdminVerifications();
    } catch (e) { window.showToast("❌ Error rejecting."); }
    document.getElementById('global-loader').classList.add('hidden');
};
if('serviceWorker' in navigator){
  window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(err=>console.warn('Offline cache worker not available:',err)));
}
})();

// ==========================================
// OFFLINE MONITOR
// ==========================================
// =========================================================
// VIBELY PROFESSIONAL OFFLINE MONITOR (Zero external dependency)
// =========================================================
(function(){
  var wasOffline = false;
  var bootOffline = !navigator.onLine;
  var retryTimer = null;

  function setOfflineVisible(show){
    var el = document.getElementById('offline-screen');
    var st = document.getElementById('offline-status-text');
    if(!el) return;
    if(show){
      wasOffline = true;
      el.classList.add('show');
      if(st) st.textContent = 'Offline • Turn on internet';
      // Hide splash if it was stuck while booting offline
      var sp = document.getElementById('splash-screen');
      if(sp && sp.style.display !== 'none'){
        sp.style.opacity = '0';
        sp.style.display = 'none';
      }
      // Pause all audio/video immediately when connection drops
      if(typeof window.vbStopAllMedia === 'function'){
        window.vbStopAllMedia(null);
      }else{
        document.querySelectorAll('audio,video').forEach(function(m){ try{ m.pause(); }catch(e){} });
      }
      if(typeof window.vbSyncNativeLayerLock === 'function') window.vbSyncNativeLayerLock();
      startAutoRecheck();
    }else{
      el.classList.remove('show');
      stopAutoRecheck();
      if(typeof window.vbSyncNativeLayerLock === 'function') window.vbSyncNativeLayerLock();
      if(wasOffline){
        wasOffline = false;
        if(bootOffline){
          // App booted completely offline (Firebase CDN couldn't load); reload cleanly once online
          bootOffline = false;
          window.location.reload();
          return;
        }
        if(typeof window.showToast === 'function'){
          window.showToast('✅ Internet Connected!');
        }
      }
    }
  }

  function pingInternet(cb){
    if(!navigator.onLine){ cb(false); return; }
    var done = false;
    var finish = function(ok){
      if(done) return;
      done = true;
      cb(ok);
    };
    var timer = setTimeout(function(){ finish(navigator.onLine); }, 3500);
    fetch('https://www.gstatic.com/generate_204?t=' + Date.now(), { mode: 'no-cors', cache: 'no-store' })
      .then(function(){ clearTimeout(timer); finish(true); })
      .catch(function(){ clearTimeout(timer); finish(false); });
  }

  function startAutoRecheck(){
    if(retryTimer) return;
    retryTimer = setInterval(function(){
      if(navigator.onLine){
        pingInternet(function(ok){ if(ok) setOfflineVisible(false); });
      }
    }, 4000);
  }
  function stopAutoRecheck(){
    if(retryTimer){ clearInterval(retryTimer); retryTimer = null; }
  }

  window.vbRetryConnection = function(){
    var btn = document.getElementById('offline-retry-btn');
    var st = document.getElementById('offline-status-text');
    if(btn){ btn.disabled = true; btn.textContent = 'Checking connection...'; }
    if(st) st.textContent = 'Checking network...';
    pingInternet(function(ok){
      if(btn){ btn.disabled = false; btn.textContent = 'Try Again'; }
      if(ok){
        setOfflineVisible(false);
      }else{
        if(st) st.textContent = 'Still offline • Please enable Mobile Data or Wi-Fi';
      }
    });
  };

  window.addEventListener('offline', function(){ setOfflineVisible(true); });
  window.addEventListener('online', function(){
    pingInternet(function(ok){ if(ok) setOfflineVisible(false); });
  });

  if(!navigator.onLine){
    setOfflineVisible(true);
  }
})();

// =========================================================================
// VIBELY INSTAGRAM PRO + WEEKLY MISSION (3,000 COINS) + NOTES MUSIC + INSTANT SUITE
// =========================================================================
(function initVibelyInstagramProSuite() {
  const DARK_SVG_POSTER = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='1' height='1'%3E%3Crect width='100%25' height='100%25' fill='%230a0a15'/%3E%3C/svg%3E";
  const IG_QUICK_EMOJIS = ['❤️','🙌','🔥','👏','😢','😍','😮','😂'];
  const PHOTO_FILTERS = [
    { id: 'none', label: 'Normal', css: 'none' },
    { id: 'clarendon', label: 'Clarendon', css: 'contrast(1.2) saturate(1.32)' },
    { id: 'gingham', label: 'Gingham', css: 'brightness(1.06) hue-rotate(-10deg) sepia(0.14)' },
    { id: 'moon', label: 'Moon', css: 'grayscale(1) contrast(1.15) brightness(1.08)' },
    { id: 'lark', label: 'Lark', css: 'contrast(0.92) brightness(1.12) saturate(1.15)' },
    { id: 'gold', label: 'Warm Gold', css: 'sepia(0.28) saturate(1.25) contrast(1.06)' },
    { id: 'vintage', label: 'Vintage', css: 'sepia(0.42) contrast(1.08) brightness(0.95)' }
  ];

  const escHtml = (s) => String(s || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const getUserByUid = (uid) => (window.allUsers || []).find(u => (u.uid || u.id) === uid) || { uid, name: 'User', avatar: 'https://picsum.photos/100' };

  /* =========================================================
     HELPER: RELATIVE TIME AGO & RICH TEXT (#hashtag / @mention)
     ========================================================= */
  window.vbTimeAgo = (ts) => {
    if (!ts) return 'Just now';
    const ms = ts?.toMillis ? ts.toMillis() : (typeof ts === 'number' ? ts : new Date(ts).getTime());
    const sec = Math.max(1, Math.floor((Date.now() - ms) / 1000));
    if (sec < 60) return 'Just now';
    const min = Math.floor(sec / 60); if (min < 60) return min + 'm';
    const hr = Math.floor(min / 60); if (hr < 24) return hr + 'h';
    const d = Math.floor(hr / 24); if (d < 7) return d + 'd';
    const w = Math.floor(d / 7); if (w < 52) return w + 'w';
    return Math.floor(d / 365) + 'y';
  };

  window.vbFormatRichText = (raw) => {
    let safe = escHtml(raw || '');
    safe = safe.replace(/(^|\s)(#[a-zA-Z0-9_\u0980-\u09FF]+)/g, '$1<span class="vb-hashtag" onclick="event.stopPropagation();window.vbSearchHashtag(\'$2\')">$2</span>');
    safe = safe.replace(/(^|\s)(@[a-zA-Z0-9_.\u0980-\u09FF]+)/g, '$1<span class="vb-mention" onclick="event.stopPropagation();window.vbOpenMention(\'$2\')">$2</span>');
    return safe;
  };

  window.vbSearchHashtag = (tag) => {
    if (typeof window.closeModals === 'function') window.closeModals();
    window.navigateTo('explore');
    const inp = document.getElementById('exploreSearch');
    if (inp) { inp.value = tag; window.vbRenderExplore(tag); }
  };

  window.vbOpenMention = (handle) => {
    const clean = String(handle || '').replace(/^@/, '').toLowerCase();
    const u = (window.allUsers || []).find(x => (x.name || '').toLowerCase().replace(/\s+/g,'') === clean || (x.name || '').toLowerCase().includes(clean));
    if (u) {
      if (typeof window.closeModals === 'function') window.closeModals();
      window.viewProfile(u.uid || u.id);
    }
  };

  /* =========================================================
     WEEKLY MISSION SYSTEM (7 Daily Stories + 3 Posts + 2 Reels = 3,000 COINS)
     ========================================================= */
  function getLocalDateKey(d = new Date()) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
  function getCurrentWeekInfo() {
    const now = new Date();
    const dayIdx = (now.getDay() + 6) % 7; // Monday = 0 ... Sunday = 6
    const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dayIdx);
    const weekKey = 'W_' + getLocalDateKey(monday);
    const days = [];
    const labels = ['M','T','W','T','F','S','S'];
    for (let i = 0; i < 7; i++) {
      const dt = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
      days.push({ key: getLocalDateKey(dt), label: labels[i], isToday: i === dayIdx });
    }
    return { weekKey, days, todayKey: getLocalDateKey(now), daysLeft: 7 - dayIdx };
  }

  let vbWeeklyState = { weekKey: '', storyDays: [], postsCount: 0, reelsCount: 0, claimed: false };

  function renderWeeklyMissionUI() {
    const info = getCurrentWeekInfo();
    if (vbWeeklyState.weekKey !== info.weekKey) {
      vbWeeklyState = { weekKey: info.weekKey, storyDays: [], postsCount: 0, reelsCount: 0, claimed: false };
    }
    const sCnt = Math.min(7, (vbWeeklyState.storyDays || []).length);
    const pCnt = Math.min(3, Number(vbWeeklyState.postsCount || 0));
    const rCnt = Math.min(2, Number(vbWeeklyState.reelsCount || 0));
    const allDone = sCnt >= 7 && pCnt >= 3 && rCnt >= 2;
    const isClaimed = !!vbWeeklyState.claimed;

    const elLbl = document.getElementById('vb-wm-week-label');
    if (elLbl) elLbl.textContent = isClaimed ? 'Completed this week! Resets Monday.' : `${info.daysLeft} day${info.daysLeft === 1 ? '' : 's'} left this week`;

    const sEl = document.getElementById('vb-wm-story-count'); if (sEl) sEl.textContent = `${sCnt} / 7`;
    const pEl = document.getElementById('vb-wm-post-count'); if (pEl) pEl.textContent = `${pCnt} / 3`;
    const rEl = document.getElementById('vb-wm-reel-count'); if (rEl) rEl.textContent = `${rCnt} / 2`;

    const sBar = document.getElementById('vb-wm-story-bar'); if (sBar) sBar.style.width = `${(sCnt / 7) * 100}%`;
    const pBar = document.getElementById('vb-wm-post-bar'); if (pBar) pBar.style.width = `${(pCnt / 3) * 100}%`;
    const rBar = document.getElementById('vb-wm-reel-bar'); if (rBar) rBar.style.width = `${(rCnt / 2) * 100}%`;

    const daysEl = document.getElementById('vb-wm-story-days');
    if (daysEl) {
      const doneSet = new Set(vbWeeklyState.storyDays || []);
      daysEl.innerHTML = info.days.map(d => {
        const cls = doneSet.has(d.key) ? 'vb-wm-day done' : (d.isToday ? 'vb-wm-day today' : 'vb-wm-day');
        return `<div class="${cls}" title="${d.key}">${doneSet.has(d.key) ? '✓' : d.label}</div>`;
      }).join('');
    }

    const claimBtn = document.getElementById('vb-wm-claim-btn');
    window._vbWeeklyMissionReady = !!(allDone && !isClaimed);
    if (typeof window.vbUpdateTopMissionDot === 'function') {
      window.vbUpdateTopMissionDot();
    } else {
      const dot = document.getElementById('vb-mission-dot');
      if (dot) dot.classList.toggle('show', window._vbWeeklyMissionReady);
    }

    if (claimBtn) {
      claimBtn.classList.remove('ready', 'claimed');
      if (isClaimed) {
        claimBtn.disabled = true;
        claimBtn.classList.add('claimed');
        claimBtn.innerHTML = '<i class="fa-solid fa-circle-check"></i> 3,000 Coins Claimed This Week!';
      } else if (allDone) {
        claimBtn.disabled = false;
        claimBtn.classList.add('ready');
        claimBtn.innerHTML = '<i class="fa-solid fa-gift"></i> Claim 3,000 Coins Reward Now!';
      } else {
        claimBtn.disabled = true;
        claimBtn.innerHTML = '<i class="fa-solid fa-lock"></i> Complete All 3 Tasks to Unlock 3,000 Coins';
      }
    }
  }

  window.vbLoadWeeklyMission = async () => {
    const user = auth.currentUser;
    if (!user) return;
    const info = getCurrentWeekInfo();
    try {
      const uDataWm = await window.vbGetOwnUserData(user.uid);
      const wm = uDataWm ? uDataWm.weeklyMission : null;
      if (wm && wm.weekKey === info.weekKey) {
        vbWeeklyState = {
          weekKey: info.weekKey,
          storyDays: Array.isArray(wm.storyDays) ? wm.storyDays : [],
          postsCount: Number(wm.postsCount || 0),
          reelsCount: Number(wm.reelsCount || 0),
          claimed: !!wm.claimed
        };
      } else {
        vbWeeklyState = { weekKey: info.weekKey, storyDays: [], postsCount: 0, reelsCount: 0, claimed: false };
      }
    } catch (e) { console.warn('Weekly mission load skipped:', e); }
    renderWeeklyMissionUI();
  };

  window.vbRecordWeeklyMission = async (type) => {
    const user = auth.currentUser;
    if (!user || !['post', 'reel', 'story'].includes(type)) return;
    const info = getCurrentWeekInfo();
    if (vbWeeklyState.weekKey !== info.weekKey) {
      await window.vbLoadWeeklyMission();
    }
    const next = {
      weekKey: info.weekKey,
      storyDays: Array.isArray(vbWeeklyState.storyDays) ? [...vbWeeklyState.storyDays] : [],
      postsCount: Number(vbWeeklyState.postsCount || 0),
      reelsCount: Number(vbWeeklyState.reelsCount || 0),
      claimed: !!vbWeeklyState.claimed,
      updatedAt: Date.now()
    };
    if (type === 'story' && !next.storyDays.includes(info.todayKey)) {
      next.storyDays.push(info.todayKey);
    } else if (type === 'post') {
      next.postsCount = next.postsCount + 1;
    } else if (type === 'reel') {
      next.reelsCount = next.reelsCount + 1;
    }
    vbWeeklyState = next;
    renderWeeklyMissionUI();
    try {
      await setDoc(doc(db, 'users', user.uid), { weeklyMission: next }, { merge: true });
      setDoc(doc(db, 'users', user.uid, 'weekly_missions', info.weekKey), next, { merge: true }).catch(() => {});
      if (next.storyDays.length >= 7 && next.postsCount >= 3 && next.reelsCount >= 2 && !next.claimed) {
        window.showToast('🏆 Weekly Mission Complete! Open Wallet to claim 3,000 Coins!');
      }
    } catch (e) { console.warn('Weekly mission save error:', e); }
  };

  window.vbClaimWeeklyMissionReward = async () => {
    const user = auth.currentUser;
    if (!user) return;
    const info = getCurrentWeekInfo();
    await window.vbLoadWeeklyMission();
    const sCnt = (vbWeeklyState.storyDays || []).length;
    const pCnt = Number(vbWeeklyState.postsCount || 0);
    const rCnt = Number(vbWeeklyState.reelsCount || 0);
    if (vbWeeklyState.claimed) return window.showToast('You already claimed this week\'s 3,000 Coins!');
    if (sCnt < 7 || pCnt < 3 || rCnt < 2) return window.showToast('Complete all 3 weekly tasks first!');

    const btn = document.getElementById('vb-wm-claim-btn');
    if (btn) btn.disabled = true;
    try {
      const credited = window.addGolpoCoins ? await window.addGolpoCoins(3000, 'Weekly Mission Reward', true) : false;
      if (credited !== false) {
        vbWeeklyState.claimed = true;
        vbWeeklyState.claimedAt = Date.now();
        await setDoc(doc(db, 'users', user.uid), { weeklyMission: vbWeeklyState }, { merge: true });
        setDoc(doc(db, 'users', user.uid, 'weekly_missions', info.weekKey), vbWeeklyState, { merge: true }).catch(() => {});
        renderWeeklyMissionUI();
        window.showToast('🎉 Congratulations! +3,000 Coins added to your Wallet!');
      }
    } catch (e) {
      window.showToast('Could not claim reward. Try again.');
      if (btn) btn.disabled = false;
    }
  };

  window.openWeeklyMissionShortcut = () => {
    if (typeof window.openUltraWallet === 'function') {
      window.openUltraWallet();
      window.vbLoadWeeklyMission();
      if (typeof window.vbLoadCreatorMilestones === 'function') window.vbLoadCreatorMilestones();
      setTimeout(() => {
        const target = document.getElementById('vb-onetime-missions-card') || document.getElementById('vb-weekly-mission-card');
        target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 260);
    }
  };

  /* =========================================================
     FIX 1: VIDEO BUFFERING LOADER + REELS PRO CONTROLS
     ========================================================= */
  window.vbGetVideoPoster = (url) => {
    if (!url || typeof url !== 'string') return DARK_SVG_POSTER;
    if (url.includes('res.cloudinary.com') && url.includes('/video/upload/')) {
      return url.replace('/video/upload/', '/video/upload/so_0,w_720,f_auto,q_auto/').replace(/\.(mp4|webm|mov|m4v)(\?.*)?$/i, '.jpg');
    }
    return DARK_SVG_POSTER;
  };

  function enhanceVideoElement(vid) {
    if (!vid || vid.dataset.vbBufReady === '1') return;
    vid.dataset.vbBufReady = '1';
    vid.setAttribute('playsinline', '');
    vid.setAttribute('webkit-playsinline', '');

    // Skip upload preview modal videos, grid thumbnails, upload tray & admin videos
    // so they show the real video frame with NO black SVG poster or stuck spinner!
    if (
      vid.classList.contains('vb-no-buf') ||
      vid.classList.contains('vb-thumb-video') ||
      vid.closest('#preview-container, #vb-upload-tray, .grid-item, #pv-media, #admin-content-list')
    ) {
      return;
    }

    const isReelPlayer = vid.classList.contains('reel-video');
    const isHomePreview = vid.classList.contains('home-reel-video');
    const isStoryVid = vid.id === 'current-story-video';
    const isFeedVideo = vid.classList.contains('post-media') && !!vid.closest('.post-card');
    if (!isReelPlayer && !isHomePreview && !isStoryVid && !isFeedVideo) return;

    const srcVal = vid.getAttribute('src') || vid.dataset.streamSrc || vid.currentSrc || '';
    // Only set poster when Cloudinary generates a real JPG thumbnail; never hide Telegram/blob frames with a black SVG!
    if (!vid.getAttribute('poster') && srcVal.includes('res.cloudinary.com') && srcVal.includes('/video/upload/')) {
      vid.setAttribute('poster', window.vbGetVideoPoster(srcVal));
    }

    const parent = vid.parentElement;
    if (!parent) return;
    if (getComputedStyle(parent).position === 'static') parent.style.position = 'relative';

    let buf = parent.querySelector(':scope > .vb-ig-buffer');
    if (!buf) {
      buf = document.createElement('div');
      buf.className = 'vb-ig-buffer';
      buf.innerHTML = '<div class="vb-ig-ring"></div>';
      parent.appendChild(buf);
    }
    let shimmer = null;
    if (isReelPlayer) {
      shimmer = parent.querySelector(':scope > .vb-reel-shimmer');
      if (!shimmer) {
        shimmer = document.createElement('div');
        shimmer.className = 'vb-reel-shimmer';
        parent.appendChild(shimmer);
      }
      attachReelProControls(vid, parent);
    }

    const showBuf = () => { buf.classList.add('show'); if (shimmer) shimmer.classList.add('show'); };
    const hideBuf = () => { buf.classList.remove('show'); if (shimmer) shimmer.classList.remove('show'); };

    if (isReelPlayer && vid.readyState < 3 && !vid.paused) showBuf();
    ['waiting','stalled','seeking'].forEach(ev => vid.addEventListener(ev, showBuf));
    vid.addEventListener('loadstart', () => { if (!vid.paused) showBuf(); });
    ['playing','canplay','canplaythrough','loadeddata','error','pause'].forEach(ev => vid.addEventListener(ev, hideBuf));
    vid.addEventListener('timeupdate', () => { if (vid.currentTime > 0 && !vid.paused) hideBuf(); });
  }

  function attachReelProControls(vid, wrap) {
    if (wrap.dataset.vbReelPro === '1') return;
    wrap.dataset.vbReelPro = '1';

    const progWrap = document.createElement('div');
    progWrap.className = 'vb-reel-progress-wrap';
    progWrap.innerHTML = '<div class="vb-reel-progress-track"><div class="vb-reel-progress-fill"></div></div>';
    const fill = progWrap.querySelector('.vb-reel-progress-fill');
    wrap.appendChild(progWrap);

    const speedPill = document.createElement('div');
    speedPill.className = 'vb-speed-pill';
    speedPill.innerHTML = '<i class="fa-solid fa-forward"></i> 2× Speed';
    wrap.appendChild(speedPill);

    vid.addEventListener('timeupdate', () => {
      if (vid.duration && isFinite(vid.duration)) {
        fill.style.width = Math.min(100, (vid.currentTime / vid.duration) * 100) + '%';
      }
    });

    progWrap.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!vid.duration || !isFinite(vid.duration)) return;
      const rect = progWrap.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      vid.currentTime = ratio * vid.duration;
      fill.style.width = (ratio * 100) + '%';
    });

    let holdTimer = null, holdMode = null;
    wrap.addEventListener('touchstart', (e) => {
      if (e.target.closest('.reel-actions,.reel-user,.reel-follow-btn,.reel-sound-toggle,.vb-reel-progress-wrap')) return;
      const x = e.touches[0].clientX;
      const w = window.innerWidth;
      const isEdge = (x < w * 0.22 || x > w * 0.78);
      holdTimer = setTimeout(() => {
        if (isEdge) {
          holdMode = 'speed';
          vid.playbackRate = 2.0;
          speedPill.classList.add('show');
        } else {
          holdMode = 'pause';
          vid.pause();
          wrap.classList.add('vb-reel-paused');
        }
      }, 280);
    }, { passive: true });

    const endHold = () => {
      clearTimeout(holdTimer);
      if (holdMode === 'speed') {
        vid.playbackRate = 1.0;
        speedPill.classList.remove('show');
      } else if (holdMode === 'pause') {
        wrap.classList.remove('vb-reel-paused');
        vid.play().catch(()=>{});
      }
      holdMode = null;
    };
    wrap.addEventListener('touchend', endHold, { passive: true });
    wrap.addEventListener('touchcancel', endHold, { passive: true });

    const actions = wrap.querySelector('.reel-actions');
    const reelItem = wrap.closest('.reel-item');
    const reelId = reelItem?.id?.replace('reel-item-', '');
    if (actions && reelId && !actions.querySelector('.vb-reel-save-btn')) {
      const saved = window.vbIsSaved('reel', reelId);
      const saveBtn = document.createElement('div');
      saveBtn.className = 'reel-action-btn vb-reel-save-btn';
      saveBtn.innerHTML = `<i class="${saved ? 'fa-solid' : 'fa-regular'} fa-bookmark" style="color:${saved ? '#f6dc7a' : '#fff'};font-size:23px;"></i><span>${saved ? 'Saved' : 'Save'}</span>`;
      saveBtn.onclick = (e) => { e.stopPropagation(); window.vbToggleSave('reel', reelId, saveBtn); };
      actions.insertBefore(saveBtn, actions.lastElementChild);
    }
  }

  /* =========================================================
     FIX 2: REAL-TIME IN-APP NOTIFICATIONS (FOLLOW, LIKE, COMMENT, REEL, STORY, NOTE)
     ========================================================= */
  let vbNotifUnsub = null;
  let vbNotifUid = null;
  window.vbAllNotifications = [];
  window.vbNotifFilter = 'all';
  let vbNotifBooted = false;
  window._vbStopNotifListener = () => {
    if (vbNotifUnsub) { try { vbNotifUnsub(); } catch (e) {} vbNotifUnsub = null; }
    vbNotifUid = null;
    vbNotifBooted = false;
  };

  window.vbSendNotif = async (toUid, type, postId = null, extra = {}) => {
    const me = auth.currentUser;
    if (!me || !toUid || toUid === me.uid) return;
    const meObj = getUserByUid(me.uid);
    try {
      await addDoc(collection(db, 'notifications'), {
        fromUid: me.uid,
        toUid,
        type,
        postId: postId || null,
        mediaType: extra.mediaType || null,
        mediaThumb: extra.mediaThumb || null,
        previewText: extra.previewText ? String(extra.previewText).slice(0, 90) : '',
        senderName: meObj.name || 'Someone',
        senderAvatar: meObj.avatar || 'https://picsum.photos/100',
        read: false,
        timestamp: Date.now(),
        createdAt: serverTimestamp()
      });
    } catch (e) { console.warn('Notif write skipped:', e); }
  };

  function setupNotificationsPageChrome() {
    const page = document.getElementById('notifications-page');
    if (!page || page.dataset.vbUpgraded === '1') return;
    page.dataset.vbUpgraded = '1';
    const topBar = page.querySelector('.top-bar');
    if (topBar) {
      topBar.innerHTML = `
        <div class="vb-notif-topbar-extra">
          <i class="fa-solid fa-arrow-left header-icon" onclick="navigateTo('home')"></i>
          <h2 style="font-size:1.25rem;flex:1;">Notifications</h2>
          <button type="button" onclick="window.vbMarkAllNotifsRead()" style="border:none;background:transparent;color:#b8860b;font-size:12px;font-weight:700;cursor:pointer;">Mark read</button>
        </div>`;
    }
    const filters = document.createElement('div');
    filters.className = 'vb-notif-filters';
    filters.innerHTML = `
      <button type="button" class="vb-chip active" data-nf="all" onclick="window.vbSetNotifFilter('all',this)">All</button>
      <button type="button" class="vb-chip" data-nf="like" onclick="window.vbSetNotifFilter('like',this)">❤️ Likes</button>
      <button type="button" class="vb-chip" data-nf="comment" onclick="window.vbSetNotifFilter('comment',this)">💬 Comments</button>
      <button type="button" class="vb-chip" data-nf="follow" onclick="window.vbSetNotifFilter('follow',this)">👤 Follows</button>`;
    const list = document.getElementById('notifications-list');
    if (list) page.insertBefore(filters, list);
  }

  window.vbSetNotifFilter = (f, btn) => {
    window.vbNotifFilter = f;
    document.querySelectorAll('.vb-notif-filters .vb-chip').forEach(b => b.classList.toggle('active', b === btn));
    window.vbRenderNotifications();
  };

  window.vbMarkAllNotifsRead = () => {
    const uid = auth.currentUser?.uid || '';
    const now = Date.now();
    localStorage.setItem('lastNotifCheck_' + uid, String(now));
    localStorage.setItem('lastNotifCheck', String(now));
    const topBadge = document.getElementById('top-notif-badge');
    if (topBadge) topBadge.style.display = 'none';
    window.vbRenderNotifications();
  };

  function showLiveNotifPill(n) {
    const pill = document.getElementById('vb-live-notif-pill');
    const av = document.getElementById('vb-live-notif-av');
    const txt = document.getElementById('vb-live-notif-txt');
    if (!pill || !av || !txt) return;
    const u = getUserByUid(n.fromUid);
    av.src = u.avatar || n.senderAvatar || 'https://picsum.photos/100';
    const name = u.name !== 'User' ? u.name : (n.senderName || 'Someone');
    const labelMap = {
      like: 'liked your post', reel_like: 'liked your reel', story_like: 'liked your story',
      comment: 'commented on your post', reel_comment: 'commented on your reel',
      comment_like: 'liked your comment', story_reply: 'replied to your story',
      follow: 'started following you', note_reply: 'replied to your note',
      note_like: 'liked your note', story_share: 'shared your post to their story'
    };
    txt.innerHTML = `<strong>${escHtml(name)}</strong> ${labelMap[n.type] || 'interacted with you'}`;
    pill.classList.add('show');
    clearTimeout(window._vbNotifPillTimer);
    window._vbNotifPillTimer = setTimeout(() => pill.classList.remove('show'), 3600);
  }

  window.vbRenderNotifications = () => {
    setupNotificationsPageChrome();
    const list = document.getElementById('notifications-list');
    if (!list) return;
    const uid = auth.currentUser?.uid || '';
    const lastCheck = Number(localStorage.getItem('lastNotifCheck_' + uid) || localStorage.getItem('lastNotifCheck') || 0);
    const f = window.vbNotifFilter || 'all';
    const items = window.vbAllNotifications.filter(n => {
      if (f === 'all') return true;
      if (f === 'like') return ['like','reel_like','story_like','comment_like','note_like'].includes(n.type);
      if (f === 'comment') return ['comment','reel_comment','story_reply','note_reply'].includes(n.type);
      if (f === 'follow') return n.type === 'follow';
      return true;
    });

    if (!items.length) {
      list.innerHTML = '<div style="text-align:center;padding:48px 20px;color:#8892a6;"><i class="fa-regular fa-bell" style="font-size:38px;color:#d4af37;margin-bottom:12px;display:block;"></i>No notifications here yet.</div>';
      return;
    }

    const now = Date.now(), dayMs = 86400000, weekMs = 7 * dayMs;
    const groups = { Today: [], 'This Week': [], Earlier: [] };
    items.forEach(n => {
      const t = n.timestamp?.toMillis ? n.timestamp.toMillis() : (Number(n.timestamp) || 0);
      if (now - t < dayMs) groups.Today.push(n);
      else if (now - t < weekMs) groups['This Week'].push(n);
      else groups.Earlier.push(n);
    });

    const me = getUserByUid(uid);
    const myFollowing = Array.isArray(me.following) ? me.following : [];
    list.innerHTML = '';

    Object.entries(groups).forEach(([label, arr]) => {
      if (!arr.length) return;
      const h = document.createElement('div');
      h.className = 'vb-notif-sec-title';
      h.textContent = label;
      list.appendChild(h);

      arr.forEach(n => {
        const u = getUserByUid(n.fromUid);
        const name = (u.name && u.name !== 'User') ? u.name : (n.senderName || 'Someone');
        const avatar = (u.avatar && !u.avatar.includes('picsum.photos/100')) ? u.avatar : (n.senderAvatar || u.avatar || 'https://picsum.photos/100');
        const ts = n.timestamp?.toMillis ? n.timestamp.toMillis() : (Number(n.timestamp) || 0);
        const isUnread = ts > lastCheck;

        let actionTxt = 'started following you.';
        let dotCls = 'follow', dotIcon = 'fa-user-plus';
        if (n.type === 'like') { actionTxt = 'liked your post.'; dotCls = 'like'; dotIcon = 'fa-heart'; }
        else if (n.type === 'reel_like') { actionTxt = 'liked your reel.'; dotCls = 'like'; dotIcon = 'fa-heart'; }
        else if (n.type === 'story_like') { actionTxt = 'liked your story.'; dotCls = 'like'; dotIcon = 'fa-heart'; }
        else if (n.type === 'comment_like') { actionTxt = `liked your comment${n.previewText ? `: "${escHtml(n.previewText)}"` : '.'}`; dotCls = 'like'; dotIcon = 'fa-heart'; }
        else if (n.type === 'comment') { actionTxt = `commented${n.previewText ? `: "${escHtml(n.previewText)}"` : ' on your post.'}`; dotCls = 'comment'; dotIcon = 'fa-comment'; }
        else if (n.type === 'reel_comment') { actionTxt = `commented on your reel${n.previewText ? `: "${escHtml(n.previewText)}"` : '.'}`; dotCls = 'comment'; dotIcon = 'fa-comment'; }
        else if (n.type === 'story_reply') { actionTxt = `replied to your story${n.previewText ? `: "${escHtml(n.previewText)}"` : '.'}`; dotCls = 'comment'; dotIcon = 'fa-comment'; }
        else if (n.type === 'note_reply') { actionTxt = `replied to your note${n.previewText ? `: "${escHtml(n.previewText)}"` : '.'}`; dotCls = 'comment'; dotIcon = 'fa-comment'; }
        else if (n.type === 'note_like') { actionTxt = `liked your note${n.previewText ? `: "${escHtml(n.previewText)}"` : '.'}`; dotCls = 'like'; dotIcon = 'fa-heart'; }
        else if (n.type === 'story_share') { actionTxt = 'shared your post to their story.'; dotCls = 'follow'; dotIcon = 'fa-share'; }

        let rightHtml = '';
        if (n.type === 'follow') {
          const isFol = myFollowing.includes(n.fromUid);
          const fLbl = isFol ? 'Following' : 'Follow Back';
          const fCls = isFol ? 'vb-notif-fbtn following' : 'vb-notif-fbtn follow-back';
          rightHtml = `<button type="button" class="${fCls}" data-vb-follow-uid="${escHtml(n.fromUid)}" onclick="event.stopPropagation();window.toggleFollow('${n.fromUid}',${isFol})">${fLbl}</button>`;
        } else {
          let thumb = n.mediaThumb || '';
          if (!thumb && n.postId) {
            const p = (window.allPosts || []).find(x => x.id === n.postId);
            const r = (window.allReelsGlobal || []).find(x => x.id === n.postId);
            if (p) thumb = p.mediaUrl;
            else if (r) thumb = window.vbGetVideoPoster(r.mediaUrl);
          }
          if (thumb && thumb !== DARK_SVG_POSTER) {
            rightHtml = `<img class="vb-notif-thumb" src="${escHtml(thumb)}" alt="">`;
          }
        }

        const row = document.createElement('div');
        row.className = 'vb-notif-row' + (isUnread ? ' unread' : '');
        row.innerHTML = `
          <div class="vb-notif-av-wrap" data-vb-uid="${escHtml(n.fromUid)}" onclick="window.vbHandleAvatarClick && window.vbHandleAvatarClick('${escHtml(n.fromUid)}', event)">
            <img src="${escHtml(avatar)}" alt="">
            <span class="vb-notif-type-dot ${dotCls}"><i class="fa-solid ${dotIcon}"></i></span>
          </div>
          <div class="vb-notif-body">
            <strong style="cursor:pointer;" onclick="window.vbHandleNameClick && window.vbHandleNameClick('${escHtml(n.fromUid)}', event)">${escHtml(name)}</strong> ${actionTxt}<span class="vb-notif-time">${window.vbTimeAgo(ts)}</span>
          </div>
          ${rightHtml}`;
        row.onclick = () => {
          if ((n.type === 'reel_like' || n.type === 'reel_comment') && n.postId) window.navigateTo('reels', n.postId);
          else if ((n.type === 'like' || n.type === 'comment' || n.type === 'comment_like') && n.postId && (window.allPosts || []).some(p => p.id === n.postId)) window.openPostViewer(n.postId);
          else window.viewProfile(n.fromUid);
        };
        list.appendChild(row);
      });
    });
  };

  window.vbStartFixedNotifications = (user) => {
    if (!user) { window._vbStopNotifListener(); return; }
    if (vbNotifUnsub && vbNotifUid === user.uid) return; // Prevents duplicate listeners & double reads!
    window._vbStopNotifListener();
    vbNotifUid = user.uid;
    vbNotifBooted = false;
    const handleNotifSnap = (snap) => {
      const arr = [];
      const lastCheck = Number(localStorage.getItem('lastNotifCheck_' + user.uid) || localStorage.getItem('lastNotifCheck') || 0);
      let unread = 0;
      const prevIds = new Set(window.vbAllNotifications.map(x => x.id));

      snap.forEach(d => {
        const data = { id: d.id, ...d.data() };
        arr.push(data);
        const ts = data.timestamp?.toMillis ? data.timestamp.toMillis() : (Number(data.timestamp) || 0);
        if (ts > lastCheck) unread++;
      });
      arr.sort((a, b) => {
        const ta = a.timestamp?.toMillis ? a.timestamp.toMillis() : (Number(a.timestamp) || 0);
        const tb = b.timestamp?.toMillis ? b.timestamp.toMillis() : (Number(b.timestamp) || 0);
        return tb - ta;
      });

      if (vbNotifBooted && arr.length) {
        const newest = arr[0];
        if (!prevIds.has(newest.id)) showLiveNotifPill(newest);
      }
      vbNotifBooted = true;
      window.vbAllNotifications = arr.slice(0, 60);

      const topBadge = document.getElementById('top-notif-badge');
      const isNotifActive = document.getElementById('notifications-page')?.classList.contains('active');
      if (topBadge) {
        if (unread > 0 && !isNotifActive) {
          topBadge.textContent = unread > 9 ? '9+' : String(unread);
          topBadge.style.display = 'flex';
        } else {
          topBadge.style.display = 'none';
        }
      }
      window.vbRenderNotifications();
    };

    // Query NEWEST 50 notifications when composite index is Enabled; otherwise back off 10 min before retrying index
    const IDX_RETRY_KEY = 'vb_notif_idx_retry_at';
    const skipIndexed = Date.now() < vbToNum(localStorage.getItem(IDX_RETRY_KEY), 0);
    const startFallback = () => {
      if(vbNotifUnsub){ try{ vbNotifUnsub(); }catch(e){} }
      const qFallback = query(collection(db, 'notifications'), where('toUid', '==', user.uid), limit(120));
      vbNotifUnsub = onSnapshot(qFallback, handleNotifSnap, (e2) => console.warn('Notification listener error:', e2));
    };
    if (skipIndexed) {
      startFallback();
    } else {
      try{
        const qOrdered = query(collection(db, 'notifications'), where('toUid', '==', user.uid), orderBy('timestamp', 'desc'), limit(50));
        vbNotifUnsub = onSnapshot(qOrdered, (snap) => {
          try{ localStorage.removeItem(IDX_RETRY_KEY); }catch(e){}
          handleNotifSnap(snap);
        }, (err) => {
          try{ localStorage.setItem(IDX_RETRY_KEY, String(Date.now() + 600000)); }catch(e){}
          console.warn('Notifications index not ready — using live fallback for 10 min:', err?.message || err);
          startFallback();
        });
      }catch(e){
        startFallback();
      }
    }
  };

  if (typeof window.toggleReelLike === 'function') {
    const origReelLike = window.toggleReelLike;
    window.toggleReelLike = (reelId, btn) => {
      const rCheck = (window.allReelsGlobal || []).find(x => x.id === reelId);
      const wasLiked = rCheck
        ? (Array.isArray(rCheck.likes) && rCheck.likes.includes(auth.currentUser?.uid))
        : !!btn?.querySelector?.('i')?.classList?.contains('fa-solid');
      origReelLike(reelId, btn);
      if (!wasLiked) {
        const r = (window.allReelsGlobal || []).find(x => x.id === reelId);
        if (r) window.vbSendNotif(r.uid, 'reel_like', reelId, { mediaType: 'reel', mediaThumb: window.vbGetVideoPoster(r.mediaUrl) });
      }
    };
  }
  if (typeof window.toggleStoryLike === 'function') {
    const origStoryLike = window.toggleStoryLike;
    window.toggleStoryLike = async (id) => {
      const iconBefore = document.getElementById('story-like-icon');
      const wasLiked = iconBefore?.classList.contains('fa-solid');
      await origStoryLike(id);
      if (!wasLiked) {
        const stObj = typeof window.vbGetCurrentStoryObj === 'function' ? window.vbGetCurrentStoryObj() : null;
        if (stObj && stObj.uid) {
          window.vbSendNotif(stObj.uid, 'story_like', id, { mediaType: 'story', mediaThumb: stObj.mediaUrl });
        }
      }
    };
  }

  /* =========================================================
     FIX 3: AUTHENTIC INSTAGRAM COMMENTS + PRE-SET EMOJI BAR + SEND FIX
     ========================================================= */
  let vbActivePostId = null, vbActivePostOwner = null, vbReplyTargetPost = null;
  let vbActiveReelId = null, vbActiveReelOwner = null, vbReplyTargetReel = null;

  function upgradeCommentModalChrome(modalId, inputId, isReel) {
    const modal = document.getElementById(modalId);
    if (!modal || modal.dataset.vbIgComments === '1') return;
    modal.dataset.vbIgComments = '1';
    const box = modal.querySelector('.modal-content');
    if (!box) return;
    box.style.height = '76vh';
    box.style.borderRadius = '24px 24px 0 0';

    const handle = document.createElement('div');
    handle.className = 'vb-sheet-handle';
    box.insertBefore(handle, box.firstChild);

    const oldInputArea = box.querySelector('.comment-input-area');
    if (!oldInputArea) return;

    const replyBar = document.createElement('div');
    replyBar.id = isReel ? 'vb-reel-reply-bar' : 'vb-post-reply-bar';
    replyBar.className = 'vb-reply-banner';
    replyBar.innerHTML = `<span class="vb-rb-txt"></span><i class="fa-solid fa-xmark" style="cursor:pointer;" onclick="window.vbClearCommentReply(${isReel})"></i>`;

    const emojiBar = document.createElement('div');
    emojiBar.className = 'vb-ig-emoji-bar';
    emojiBar.innerHTML = IG_QUICK_EMOJIS.map(em =>
      `<button type="button" class="vb-ig-emoji-btn" onclick="window.vbInsertCommentEmoji('${inputId}','${em}')">${em}</button>`
    ).join('');

    oldInputArea.className = 'vb-ig-input-pill';
    const myAv = getUserByUid(auth.currentUser?.uid).avatar || 'https://picsum.photos/100';
    oldInputArea.innerHTML = `
      <img class="vb-my-cmt-av" src="${escHtml(myAv)}" style="width:34px;height:34px;border-radius:50%;object-fit:cover;flex-shrink:0;">
      <div class="vb-ig-input-box">
        <input type="text" id="${inputId}" placeholder="Add a comment..." autocomplete="off">
        <button type="button" class="vb-ig-send-circle" id="${isReel ? 'vb-send-reel-cmt' : 'vb-send-post-cmt'}" aria-label="Post comment"><i class="fa-solid fa-paper-plane"></i></button>
      </div>`;

    box.insertBefore(replyBar, oldInputArea);
    box.insertBefore(emojiBar, oldInputArea);

    const sendFn = isReel ? window.vbSubmitReelComment : window.vbSubmitPostComment;
    document.getElementById(isReel ? 'vb-send-reel-cmt' : 'vb-send-post-cmt').onclick = sendFn;
    document.getElementById(inputId).addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); sendFn(); }
    });
  }

  window.vbInsertCommentEmoji = (inputId, emoji) => {
    const inp = document.getElementById(inputId);
    if (!inp) return;
    const s = inp.selectionStart ?? inp.value.length;
    const e = inp.selectionEnd ?? inp.value.length;
    inp.value = inp.value.slice(0, s) + emoji + inp.value.slice(e);
    inp.focus();
    inp.setSelectionRange(s + emoji.length, s + emoji.length);
  };

  window.vbClearCommentReply = (isReel) => {
    if (isReel) vbReplyTargetReel = null; else vbReplyTargetPost = null;
    document.getElementById(isReel ? 'vb-reel-reply-bar' : 'vb-post-reply-bar')?.classList.remove('show');
  };

  window.vbStartCommentReply = (username, isReel) => {
    if (isReel) vbReplyTargetReel = username; else vbReplyTargetPost = username;
    const bar = document.getElementById(isReel ? 'vb-reel-reply-bar' : 'vb-post-reply-bar');
    if (bar) { bar.querySelector('.vb-rb-txt').textContent = `Replying to @${username}`; bar.classList.add('show'); }
    const inp = document.getElementById(isReel ? 'new-reel-comment-text' : 'new-comment-text');
    if (inp) {
      if (!inp.value.startsWith(`@${username} `)) inp.value = `@${username} ` + inp.value;
      inp.focus();
    }
  };

  function renderIgCommentList(listEl, comments, colName, docId, ownerUid, isReel) {
    const myUid = auth.currentUser?.uid;
    listEl.innerHTML = '';
    if (!comments || !comments.length) {
      listEl.innerHTML = '<div style="text-align:center;padding:42px 16px;color:#8892a6;"><div style="font-size:16px;font-weight:700;margin-bottom:4px;">No comments yet</div><div style="font-size:12.5px;">Start the conversation.</div></div>';
      return;
    }
    comments.forEach((c, idx) => {
      const u = getUserByUid(c.uid);
      const likes = Array.isArray(c.likes) ? c.likes : [];
      const isLiked = !!(myUid && likes.includes(myUid));
      const isAuthor = c.uid === ownerUid;
      const safeName = (u.name || 'User').replace(/'/g, "\\'");
      const row = document.createElement('div');
      row.className = 'vb-ig-comment';
      row.innerHTML = `
        <img class="vb-ig-comment-av" src="${escHtml(u.avatar || 'https://picsum.photos/100')}" onclick="closeModals(null);viewProfile('${c.uid}')">
        <div class="vb-ig-comment-main">
          <div class="vb-ig-comment-head">
            <strong style="cursor:pointer;" onclick="closeModals(null);viewProfile('${c.uid}')">${escHtml(u.name || 'User')}</strong>
            ${isAuthor ? '<span class="vb-ig-author-pill">Author</span>' : ''}
            <span style="color:#8892a6;font-size:11.5px;">${window.vbTimeAgo(c.timestamp)}</span>
          </div>
          <div class="vb-ig-comment-text">${window.vbFormatRichText(c.text)}</div>
          <div class="vb-ig-comment-meta">
            <span onclick="window.vbStartCommentReply('${safeName}',${isReel})">Reply</span>
            ${c.uid === myUid
              ? `<span style="color:#ef4444;" onclick="window.vbDeleteIgComment('${colName}','${docId}',${idx},${isReel})">Delete</span>`
              : `<span style="color:#ef4444;" onclick="openReportModal('comment','${docId}','${c.uid}')">Report</span>`}
          </div>
        </div>
        <div class="vb-ig-comment-like ${isLiked ? 'liked' : ''}" onclick="window.vbToggleCommentLike('${colName}','${docId}',${idx},${isReel},this)">
          <i class="${isLiked ? 'fa-solid' : 'fa-regular'} fa-heart"></i>
          <span>${likes.length > 0 ? likes.length : ''}</span>
        </div>`;
      listEl.appendChild(row);
    });
  }

  window.vbToggleCommentLike = async (colName, docId, idx, isReel) => {
    const myUid = auth.currentUser?.uid;
    if (!myUid) return;
    try {
      const ref = doc(db, colName, docId);
      const snap = await getDoc(ref);
      if (!snap.exists()) return;
      const arr = Array.isArray(snap.data().comments) ? [...snap.data().comments] : [];
      const target = arr[idx];
      if (!target) return;
      const likes = Array.isArray(target.likes) ? [...target.likes] : [];
      const i = likes.indexOf(myUid);
      if (i >= 0) likes.splice(i, 1); else likes.push(myUid);
      arr[idx] = { ...target, likes };
      await updateDoc(ref, { comments: arr });
      if (i < 0) window.vbSendNotif(target.uid, 'comment_like', docId, { previewText: target.text });
      if (isReel) window.openReelComments(docId);
      else {
        const p = (window.allPosts || []).find(x => x.id === docId);
        if (p) p.comments = arr;
        renderIgCommentList(document.getElementById('comments-list'), arr, 'posts', docId, vbActivePostOwner, false);
      }
    } catch (e) { window.showToast('Could not like comment'); }
  };

  window.vbDeleteIgComment = async (colName, docId, idx, isReel) => {
    try {
      const ref = doc(db, colName, docId);
      const snap = await getDoc(ref);
      if (!snap.exists()) return;
      const arr = Array.isArray(snap.data().comments) ? [...snap.data().comments] : [];
      if (!arr[idx] || arr[idx].uid !== auth.currentUser?.uid) return;
      arr.splice(idx, 1);
      await updateDoc(ref, { comments: arr });
      window.showToast('Comment deleted');
      if (isReel) window.openReelComments(docId);
      else {
        const p = (window.allPosts || []).find(x => x.id === docId);
        if (p) p.comments = arr;
        renderIgCommentList(document.getElementById('comments-list'), arr, 'posts', docId, vbActivePostOwner, false);
      }
    } catch (e) { window.showToast('Could not delete comment'); }
  };

  window.openComments = async (postId, ownerUid) => {
    vbActivePostId = postId; vbActivePostOwner = ownerUid;
    window.actComId = postId;
    upgradeCommentModalChrome('comments-modal', 'new-comment-text', false);
    window.vbClearCommentReply(false);
    const _cm = document.getElementById('comments-modal');
    if (_cm) { _cm.dataset.postId = postId; _cm.classList.remove('hidden'); }
    const list = document.getElementById('comments-list');
    const p = (window.allPosts || []).find(x => x.id === postId);
    if (p) renderIgCommentList(list, p.comments || [], 'posts', postId, ownerUid, false);
    const snap = await getDoc(doc(db, 'posts', postId)).catch(() => null);
    if (snap && snap.exists()) {
      const comments = snap.data().comments || [];
      if (p) p.comments = comments;
      renderIgCommentList(list, comments, 'posts', postId, ownerUid, false);
    }
  };

  window.vbSubmitPostComment = async () => {
    const inp = document.getElementById('new-comment-text');
    const t = inp?.value.trim();
    const me = auth.currentUser;
    if (!t || !vbActivePostId || !me) return;
    const newC = { uid: me.uid, text: t, timestamp: Date.now(), likes: [] };
    inp.value = '';
    window.vbClearCommentReply(false);
    const p = (window.allPosts || []).find(x => x.id === vbActivePostId);
    const prevComments = p ? [...(p.comments || [])] : [];
    if (p) { p.comments = [...prevComments, newC]; renderIgCommentList(document.getElementById('comments-list'), p.comments, 'posts', vbActivePostId, vbActivePostOwner, false); }
    try {
      await updateDoc(doc(db, 'posts', vbActivePostId), { comments: arrayUnion(newC) });
      window.vbSendNotif(vbActivePostOwner, 'comment', vbActivePostId, { mediaType: 'post', mediaThumb: p?.mediaUrl, previewText: t });
    } catch (err) {
      console.error('Post comment failed:', err);
      if (p) { p.comments = prevComments; renderIgCommentList(document.getElementById('comments-list'), prevComments, 'posts', vbActivePostId, vbActivePostOwner, false); }
      window.showToast('Comment could not be saved. Check connection.');
    }
  };

  window.openReelComments = async (reelId) => {
    vbActiveReelId = reelId; window.currentReelId = reelId;
    upgradeCommentModalChrome('reel-comments-modal', 'new-reel-comment-text', true);
    window.vbClearCommentReply(true);
    document.getElementById('reel-comments-modal').classList.remove('hidden');
    const list = document.getElementById('reel-comments-list');
    list.innerHTML = '<div class="spinner" style="margin:20px auto;"></div>';
    const snap = await getDoc(doc(db, 'reels', reelId)).catch(() => null);
    if (!snap || !snap.exists()) {
      list.innerHTML = '<div style="text-align:center;padding:24px;color:#8892a6;">Reel unavailable.</div>';
      return;
    }
    const d = snap.data();
    vbActiveReelOwner = d.uid;
    renderIgCommentList(list, d.comments || [], 'reels', reelId, d.uid, true);
  };

  window.vbSubmitReelComment = async () => {
    const inp = document.getElementById('new-reel-comment-text');
    const t = inp?.value.trim();
    const me = auth.currentUser;
    if (!t || !vbActiveReelId || !me) return;
    const newC = { uid: me.uid, text: t, timestamp: Date.now(), likes: [] };
    inp.value = '';
    window.vbClearCommentReply(true);
    const r = (window.allReelsGlobal || []).find(x => x.id === vbActiveReelId);
    try {
      await updateDoc(doc(db, 'reels', vbActiveReelId), { comments: arrayUnion(newC) });
      if (r) { r.comments = [...(r.comments || []), newC]; }
      document.querySelectorAll(`.reel-item[data-reel-id="${vbActiveReelId}"] .comments-count, #reel-item-${vbActiveReelId} .comments-count`).forEach(el => {
        el.textContent = String((parseInt(el.textContent, 10) || 0) + 1);
      });
      window.vbSendNotif(vbActiveReelOwner || r?.uid, 'reel_comment', vbActiveReelId, { mediaType: 'reel', mediaThumb: window.vbGetVideoPoster(r?.mediaUrl), previewText: t });
      window.openReelComments(vbActiveReelId);
    } catch (err) {
      console.error('Reel comment failed:', err);
      window.showToast('Reel comment could not be saved. Check connection.');
    }
  };
  window.postReelComment = window.vbSubmitReelComment;

  /* =========================================================
     FIXED NOTES SYSTEM (SAVES IN users/{uid}.activeNote) + APP MUSIC PICKER + VIEWER
     ========================================================= */
  let vbNoteDraftMusic = null; // { url, name, artist }
  let vbNoteDraftAudio = null;
  let vbNoteSongsCache = [];
  let vbNotePickerAudio = null;
  let vbNotePickerBtn = null;
  let vbNoteViewerAudio = null;
  let vbViewingNoteUser = null;

  function stopNoteAudios() {
    [vbNoteDraftAudio, vbNotePickerAudio, vbNoteViewerAudio].forEach(a => {
      if (a) { try { a.pause(); a.currentTime = 0; } catch (e) {} }
    });
    vbNoteDraftAudio = null; vbNotePickerAudio = null; vbNoteViewerAudio = null;
    if (vbNotePickerBtn) { vbNotePickerBtn.classList.remove('playing'); vbNotePickerBtn.innerHTML = '<i class="fas fa-play"></i>'; vbNotePickerBtn = null; }
  }

  function renderNoteDraftMusicBadge() {
    const box = document.getElementById('vb-note-selected-music');
    const nameEl = document.getElementById('vb-note-selected-music-name');
    if (!box || !nameEl) return;
    if (vbNoteDraftMusic && vbNoteDraftMusic.url) {
      nameEl.textContent = vbNoteDraftMusic.name || 'Selected Song';
      box.classList.remove('hidden');
    } else {
      box.classList.add('hidden');
    }
  }

  window.vbOpenMyNoteComposer = () => {
    stopNoteAudios();
    const me = auth.currentUser;
    const myU = getUserByUid(me?.uid);
    const active = myU?.activeNote && Number(myU.activeNote.expiresAt || 0) > Date.now() ? myU.activeNote : null;
    const inp = document.getElementById('vb-note-input');
    if (inp) inp.value = active?.text || '';
    vbNoteDraftMusic = active?.musicUrl ? { url: active.musicUrl, name: active.musicName || 'Song', artist: active.musicArtist || '' } : null;
    renderNoteDraftMusicBadge();
    document.getElementById('vb-note-modal')?.classList.remove('hidden');
  };

  window.vbCloseNoteModal = () => {
    stopNoteAudios();
    document.getElementById('vb-note-modal')?.classList.add('hidden');
  };

  window.vbAppendNoteEmoji = (em) => {
    const i = document.getElementById('vb-note-input');
    if (i && i.value.length < 58) { i.value += em; i.focus(); }
  };

  window.vbClearNoteMusic = () => {
    stopNoteAudios();
    vbNoteDraftMusic = null;
    renderNoteDraftMusicBadge();
  };

  window.vbToggleNoteDraftPreview = () => {
    if (!vbNoteDraftMusic?.url) return;
    const btn = document.getElementById('vb-note-music-play-btn');
    if (vbNoteDraftAudio && !vbNoteDraftAudio.paused) {
      vbNoteDraftAudio.pause();
      if (btn) { btn.classList.remove('playing'); btn.innerHTML = '<i class="fas fa-play"></i>'; }
      return;
    }
    stopNoteAudios();
    vbNoteDraftAudio = new Audio(vbNoteDraftMusic.url);
    if (typeof window.vbPlayJsAudio === 'function') window.vbPlayJsAudio(vbNoteDraftAudio);
    else vbNoteDraftAudio.play().catch(()=>{});
    if (btn) { btn.classList.add('playing'); btn.innerHTML = '<i class="fas fa-pause"></i>'; }
    vbNoteDraftAudio.onended = () => {
      if (btn) { btn.classList.remove('playing'); btn.innerHTML = '<i class="fas fa-play"></i>'; }
    };
  };

  let vbNoteMusicMatches = [];
  let vbNoteMusicQuery = '';

  function renderAllNoteMusic() {
    const list = document.getElementById('vb-note-music-list');
    if (!list) return;
    list.innerHTML = '';
    list.scrollTop = 0;
    if (!vbNoteMusicMatches.length) {
      list.innerHTML = '<p style="text-align:center;padding:24px;color:#8892a6;">No app songs found. Upload songs in Admin Panel → Music.</p>';
      return;
    }
    const escJs = s => String(s || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    const frag = document.createDocumentFragment();
    vbNoteMusicMatches.forEach(m => {
      const div = document.createElement('div');
      div.className = 'music-item';
      div.onclick = () => window.vbSelectNoteMusic(m.url, m.name, m.artist);
      div.innerHTML = `
        <div class="music-info">
          <div class="music-icon"><i class="fas fa-music"></i></div>
          <div>
            <div style="font-weight:600;font-size:13.5px;">${escHtml(m.name)}</div>
            <div style="font-size:11px;color:#8892a6;">${escHtml(m.artist || 'App Audio')}</div>
          </div>
        </div>
        <div class="music-item-actions">
          <button type="button" class="music-preview-btn" onclick="event.stopPropagation();window.vbAuditionNoteSong('${escJs(m.url)}',this)"><i class="fas fa-play"></i></button>
          <button type="button" class="music-select-btn" onclick="event.stopPropagation();window.vbSelectNoteMusic('${escJs(m.url)}','${escJs(m.name)}','${escJs(m.artist)}')">Use</button>
        </div>`;
      frag.appendChild(div);
    });
    const footer = document.createElement('div');
    footer.className = 'vb-music-loader';
    footer.innerHTML = `<span style="font-size:11.5px;color:#8892a6;">Showing all ${vbNoteMusicMatches.length} audios</span><button type="button" class="vb-music-refresh-btn" onclick="window.vbRefreshNoteMusic()"><i class="fa-solid fa-rotate"></i> Refresh</button>`;
    frag.appendChild(footer);
    list.appendChild(frag);
  }
  window.vbRefreshNoteMusic = async () => {
    const list = document.getElementById('vb-note-music-list');
    if (list) list.innerHTML = '<div class="spinner" style="margin:24px auto;"></div>';
    vbNoteSongsCache = typeof window.loadAdminMusicLibrary === 'function' ? await window.loadAdminMusicLibrary(true) : [];
    window.vbFilterNoteMusic(vbNoteMusicQuery);
  };

  window.vbOpenNoteMusicPicker = async () => {
    stopNoteAudios();
    const list = document.getElementById('vb-note-music-list');
    const modal = document.getElementById('vb-note-music-modal');
    if (!list || !modal) return;
    modal.classList.remove('hidden');
    list.innerHTML = '<div class="spinner" style="margin:24px auto;"></div><p style="text-align:center;color:#8892a6;font-size:12px;">Loading all app songs...</p>';
    try {
      vbNoteSongsCache = typeof window.loadAdminMusicLibrary === 'function' ? await window.loadAdminMusicLibrary(false) : [];
    } catch (e) { vbNoteSongsCache = []; }
    const s = document.getElementById('vb-note-music-search');
    if (s) s.value = '';
    window.vbFilterNoteMusic('');
  };

  window.vbCloseNoteMusicPicker = () => {
    stopNoteAudios();
    document.getElementById('vb-note-music-modal')?.classList.add('hidden');
  };

  window.vbFilterNoteMusic = (q) => {
    vbNoteMusicQuery = String(q || '').trim().toLowerCase();
    vbNoteMusicMatches = (vbNoteSongsCache || []).filter(m =>
      (m.name || '').toLowerCase().includes(vbNoteMusicQuery) || (m.artist || '').toLowerCase().includes(vbNoteMusicQuery)
    );
    renderAllNoteMusic();
  };

  window.vbAuditionNoteSong = (url, btn) => {
    if (vbNotePickerAudio && vbNotePickerBtn === btn && !vbNotePickerAudio.paused) {
      vbNotePickerAudio.pause();
      btn.classList.remove('playing'); btn.innerHTML = '<i class="fas fa-play"></i>';
      return;
    }
    stopNoteAudios();
    vbNotePickerAudio = new Audio(url);
    vbNotePickerBtn = btn;
    btn.classList.add('playing'); btn.innerHTML = '<i class="fas fa-pause"></i>';
    if (typeof window.vbPlayJsAudio === 'function') window.vbPlayJsAudio(vbNotePickerAudio);
    else vbNotePickerAudio.play().catch(()=>{});
    vbNotePickerAudio.onended = () => { btn.classList.remove('playing'); btn.innerHTML = '<i class="fas fa-play"></i>'; };
  };

  window.vbSelectNoteMusic = (url, name, artist) => {
    stopNoteAudios();
    vbNoteDraftMusic = { url, name, artist: artist || '' };
    renderNoteDraftMusicBadge();
    document.getElementById('vb-note-music-modal')?.classList.add('hidden');
    window.showToast(`🎵 "${name}" attached to note!`);
  };

  window.vbSaveMyNote = async () => {
    const me = auth.currentUser;
    const txt = document.getElementById('vb-note-input')?.value.trim() || '';
    if (!me) return window.showToast('Please log in first.');
    if (!txt && !vbNoteDraftMusic?.url) return window.showToast('Write a note or select a song!');

    const btn = document.getElementById('vb-save-note-btn');
    if (btn) { btn.disabled = true; btn.textContent = 'Posting...'; }
    const noteObj = {
      text: txt || `🎵 ${vbNoteDraftMusic.name}`,
      musicUrl: vbNoteDraftMusic?.url || null,
      musicName: vbNoteDraftMusic?.name || null,
      musicArtist: vbNoteDraftMusic?.artist || null,
      expiresAt: Date.now() + 86400000,
      timestamp: Date.now()
    };
    try {
      // Save directly on users/{uid} so Firestore security rules NEVER block it!
      await setDoc(doc(db, 'users', me.uid), { activeNote: noteObj }, { merge: true });
      const localMe = (window.allUsers || []).find(u => (u.uid || u.id) === me.uid);
      if (localMe) localMe.activeNote = noteObj;
      stopNoteAudios();
      document.getElementById('vb-note-modal')?.classList.add('hidden');
      window.showToast('✨ Note posted for 24 hours!');
      window.vbRenderNotesBar();
    } catch (e) {
      console.error('Note save failed:', e);
      window.showToast('Could not post note. Check internet connection.');
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = 'Share Note'; }
    }
  };

  window.vbDeleteMyNote = async () => {
    const me = auth.currentUser;
    if (!me) return;
    try {
      await setDoc(doc(db, 'users', me.uid), { activeNote: null }, { merge: true });
      const localMe = (window.allUsers || []).find(u => (u.uid || u.id) === me.uid);
      if (localMe) localMe.activeNote = null;
      vbNoteDraftMusic = null;
      document.getElementById('vb-note-input').value = '';
      stopNoteAudios();
      document.getElementById('vb-note-modal')?.classList.add('hidden');
      window.showToast('Note deleted');
      window.vbRenderNotesBar();
    } catch (e) { window.showToast('Could not delete note.'); }
  };

  window.vbOpenNoteViewer = (uid) => {
    stopNoteAudios();
    const u = getUserByUid(uid);
    const note = u?.activeNote;
    if (!note || Number(note.expiresAt || 0) <= Date.now()) return;
    vbViewingNoteUser = u;
    document.getElementById('vb-nv-title').textContent = `${u.name || 'User'}'s Note`;
    document.getElementById('vb-nv-avatar').src = u.avatar || 'https://picsum.photos/100';
    document.getElementById('vb-nv-text').textContent = note.text || '';
    const mBox = document.getElementById('vb-nv-music-box');
    const mName = document.getElementById('vb-nv-music-name');
    const mBtn = document.getElementById('vb-nv-audio-btn');
    if (note.musicUrl && mBox) {
      mName.textContent = note.musicName || 'Attached Song';
      mBox.classList.remove('hidden');
      vbNoteViewerAudio = new Audio(note.musicUrl);
      vbNoteViewerAudio.loop = true;
      if (typeof window.vbPlayJsAudio === 'function') window.vbPlayJsAudio(vbNoteViewerAudio);
      else vbNoteViewerAudio.play().catch(()=>{});
      if (mBtn) { mBtn.classList.add('playing'); mBtn.innerHTML = '<i class="fas fa-volume-up"></i>'; }
    } else if (mBox) {
      mBox.classList.add('hidden');
    }
    const rInp = document.getElementById('vb-nv-reply-input');
    if (rInp) rInp.value = '';
    document.getElementById('vb-note-viewer-modal')?.classList.remove('hidden');
  };

  window.vbToggleNoteViewerAudio = () => {
    if (!vbNoteViewerAudio) return;
    const btn = document.getElementById('vb-nv-audio-btn');
    if (vbNoteViewerAudio.paused) {
      vbNoteViewerAudio.play().catch(()=>{});
      if (btn) { btn.classList.add('playing'); btn.innerHTML = '<i class="fas fa-volume-up"></i>'; }
    } else {
      vbNoteViewerAudio.pause();
      if (btn) { btn.classList.remove('playing'); btn.innerHTML = '<i class="fas fa-volume-mute"></i>'; }
    }
  };

  window.vbCloseNoteViewer = () => {
    stopNoteAudios();
    document.getElementById('vb-note-viewer-modal')?.classList.add('hidden');
  };

  window.vbSendNoteReply = async () => {
    const me = auth.currentUser;
    const inp = document.getElementById('vb-nv-reply-input');
    const txt = inp?.value.trim();
    if (!me || !txt || !vbViewingNoteUser?.uid) return;
    const tUid = vbViewingNoteUser.uid;
    const cId = me.uid < tUid ? `${me.uid}_${tUid}` : `${tUid}_${me.uid}`;
    try {
      await addDoc(collection(db, `chats/${cId}/messages`), {
        sender: me.uid, text: `[Note Reply]: ${txt}`, timestamp: Date.now()
      });
      const k = 'golpo_recent_chats_' + me.uid;
      const rec = JSON.parse(localStorage.getItem(k) || '[]');
      if (!rec.includes(tUid)) { rec.unshift(tUid); localStorage.setItem(k, JSON.stringify(rec)); }
      window.vbSendNotif(tUid, 'note_reply', null, { previewText: txt });
      inp.value = '';
      window.vbCloseNoteViewer();
      window.showToast('💬 Reply sent in DM!');
    } catch (e) { window.showToast('Could not send reply.'); }
  };

  window.vbRenderNotesBar = () => {
    const page = document.getElementById('messages-page');
    const list = document.getElementById('messages-user-list');
    if (!page || !list) return;
    let bar = document.getElementById('vb-notes-bar');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'vb-notes-bar';
      bar.className = 'vb-notes-bar';
      page.insertBefore(bar, list);
    }
    const me = auth.currentUser;
    const now = Date.now();
    const myU = getUserByUid(me?.uid);
    const myNote = myU?.activeNote && Number(myU.activeNote.expiresAt || 0) > now ? myU.activeNote : null;
    const others = (window.allUsers || []).filter(u =>
      (u.uid || u.id) !== me?.uid && u.activeNote && Number(u.activeNote.expiresAt || 0) > now
    );

    bar.innerHTML = `
      <div class="vb-note-item" onclick="window.vbOpenMyNoteComposer()">
        <div class="vb-note-bubble">
          <div class="vb-note-txt">${escHtml(myNote?.text || 'Note...')}</div>
          ${myNote?.musicName ? `<div class="vb-note-song-mini">♪ ${escHtml(myNote.musicName)}</div>` : ''}
        </div>
        <img class="vb-note-av" src="${escHtml(myU.avatar || 'https://picsum.photos/100')}">
        <span class="vb-note-plus"><i class="fa-solid fa-plus"></i></span>
        <span class="vb-note-name">Your note</span>
      </div>
      ${others.map(u => {
        const uid = u.uid || u.id;
        return `
        <div class="vb-note-item" onclick="window.vbOpenNoteViewer('${uid}')">
          <div class="vb-note-bubble">
            <div class="vb-note-txt">${escHtml(u.activeNote.text || '')}</div>
            ${u.activeNote.musicName ? `<div class="vb-note-song-mini">♪ ${escHtml(u.activeNote.musicName)}</div>` : ''}
          </div>
          <img class="vb-note-av" src="${escHtml(u.avatar || 'https://picsum.photos/100')}">
          <span class="vb-note-name">${escHtml(u.name || 'User')}</span>
        </div>`;
      }).join('')}`;
  };

  /* =========================================================
     STORY REPLY SEND BUTTON + QUICK REACTIONS + HOLD-TO-PAUSE
     ========================================================= */
  window.vbSendStoryReplyClick = async (storyId) => {
    const inp = document.getElementById('vb-story-reply-input');
    if (!inp) return;
    const t = inp.value.trim();
    if (!t) return;
    if (typeof window.handleStoryReply === 'function') {
      await window.handleStoryReply({ key: 'Enter', target: inp }, storyId);
      const stObj = typeof window.vbGetCurrentStoryObj === 'function' ? window.vbGetCurrentStoryObj() : null;
      if (stObj?.uid) window.vbSendNotif(stObj.uid, 'story_reply', storyId, { mediaType: 'story', mediaThumb: stObj.mediaUrl, previewText: t });
    }
  };

  window.vbSendStoryReaction = async (emoji) => {
    const fl = document.createElement('div');
    fl.className = 'vb-float-emoji';
    fl.style.left = (35 + Math.random() * 30) + 'vw';
    fl.textContent = emoji;
    document.body.appendChild(fl);
    setTimeout(() => fl.remove(), 1200);
    const inp = document.getElementById('vb-story-reply-input');
    const stObj = typeof window.vbGetCurrentStoryObj === 'function' ? window.vbGetCurrentStoryObj() : null;
    if (inp && stObj) {
      inp.value = emoji;
      window.vbSendStoryReplyClick(stObj.id);
    }
  };

  (function initStoryUpgrades() {
    const sv = document.getElementById('story-viewer');
    if (!sv) return;
    let holdT = null, held = false;
    sv.addEventListener('touchstart', (e) => {
      if (e.target.closest('.story-bottom-bar,.vb-story-reactions,.story-audio-pill,.story-audio-toggle,.close-story,#story-report-btn')) return;
      holdT = setTimeout(() => {
        held = true;
        sv.classList.add('vb-hold-clean');
        if (typeof window.vbPauseStoryViewer === 'function') window.vbPauseStoryViewer();
      }, 240);
    }, { passive: true });
    const rel = () => {
      clearTimeout(holdT);
      if (held) {
        held = false;
        sv.classList.remove('vb-hold-clean');
        if (typeof window.vbResumeStoryViewer === 'function') window.vbResumeStoryViewer();
      }
    };
    sv.addEventListener('touchend', rel, { passive: true });
    sv.addEventListener('touchcancel', rel, { passive: true });

    const sBar = document.getElementById('story-bottom-bar');
    if (sBar) {
      new MutationObserver(() => {
        const isOther = !!sBar.querySelector('.story-reply-input');
        let rx = document.getElementById('vb-story-rx');
        if (isOther && !rx) {
          rx = document.createElement('div');
          rx.id = 'vb-story-rx';
          rx.className = 'vb-story-reactions';
          rx.innerHTML = ['❤️','🔥','😂','😮','😍','👏'].map(em => `<button type="button" onclick="event.stopPropagation();window.vbSendStoryReaction('${em}')">${em}</button>`).join('');
          sv.appendChild(rx);
        } else if (!isOther && rx) rx.remove();
      }).observe(sBar, { childList: true });
    }
  })();

  /* =========================================================
     NEW IG UPDATE 1: CLOSE FRIENDS MANAGER (GREEN STORY RING)
     ========================================================= */
  window.vbOpenCloseFriendsModal = () => {
    document.getElementById('profile-menu-modal')?.classList.add('hidden');
    document.getElementById('vb-close-friends-modal')?.classList.remove('hidden');
    const s = document.getElementById('vb-cf-search'); if (s) s.value = '';
    window.vbRenderCloseFriendsList('');
  };

  window.vbRenderCloseFriendsList = (q) => {
    const list = document.getElementById('vb-cf-list');
    const me = auth.currentUser;
    if (!list || !me) return;
    const myU = getUserByUid(me.uid);
    const cf = Array.isArray(myU.closeFriends) ? myU.closeFriends : [];
    const ql = String(q || '').trim().toLowerCase();
    const users = (window.allUsers || []).filter(u => (u.uid || u.id) !== me.uid && (!ql || (u.name || '').toLowerCase().includes(ql)));
    if (!users.length) { list.innerHTML = '<p style="text-align:center;color:#8892a6;padding:18px;">No users found.</p>'; return; }
    list.innerHTML = users.slice(0, 40).map(u => {
      const uid = u.uid || u.id;
      const checked = cf.includes(uid);
      return `
      <div class="list-item" style="padding:10px 4px;" onclick="window.vbToggleCloseFriend('${uid}')">
        <img src="${escHtml(u.avatar || 'https://picsum.photos/100')}" style="width:40px;height:40px;">
        <div class="list-item-content"><strong>${escHtml(u.name || 'User')}</strong><span>${checked ? 'In Close Friends ★' : 'Tap to add'}</span></div>
        <i class="fa-solid ${checked ? 'fa-circle-check' : 'fa-circle'}" style="font-size:22px;color:${checked ? '#22c55e' : '#cbd5e1'};"></i>
      </div>`;
    }).join('');
  };

  window.vbToggleCloseFriend = async (targetUid) => {
    const me = auth.currentUser;
    if (!me) return;
    const myU = getUserByUid(me.uid);
    const cf = Array.isArray(myU.closeFriends) ? [...myU.closeFriends] : [];
    const exists = cf.includes(targetUid);
    const updated = exists ? cf.filter(x => x !== targetUid) : [...cf, targetUid];
    myU.closeFriends = updated;
    window.vbRenderCloseFriendsList(document.getElementById('vb-cf-search')?.value || '');
    await setDoc(doc(db, 'users', me.uid), { closeFriends: updated }, { merge: true }).catch(() => {});
  };

  /* =========================================================
     NEW IG UPDATE 2: STORY HIGHLIGHTS ON PROFILE
     ========================================================= */
  let vbHighlightPendingStory = null;
  window.vbOpenAddHighlight = () => {
    const st = typeof window.vbGetCurrentStoryObj === 'function' ? window.vbGetCurrentStoryObj() : null;
    if (!st) return;
    vbHighlightPendingStory = st;
    if (typeof window.vbPauseStoryViewer === 'function') window.vbPauseStoryViewer();
    const inp = document.getElementById('vb-hl-title');
    if (inp) inp.value = '';
    document.getElementById('vb-highlight-modal')?.classList.remove('hidden');
  };

  window.vbCloseHighlightModal = () => {
    document.getElementById('vb-highlight-modal')?.classList.add('hidden');
    if (typeof window.vbResumeStoryViewer === 'function') window.vbResumeStoryViewer();
  };

  window.vbConfirmAddHighlight = async () => {
    const me = auth.currentUser;
    const title = document.getElementById('vb-hl-title')?.value.trim() || 'Highlights';
    if (!me || !vbHighlightPendingStory) return;
    const myU = getUserByUid(me.uid);
    const highlights = Array.isArray(myU.highlights) ? [...myU.highlights] : [];
    const item = {
      id: 'hl_' + Date.now(),
      title,
      cover: vbHighlightPendingStory.mediaUrl.replace(/\.(mp4|webm|mov)$/i, '.jpg'),
      mediaUrl: vbHighlightPendingStory.mediaUrl,
      musicUrl: vbHighlightPendingStory.musicUrl || null,
      musicName: vbHighlightPendingStory.musicName || null,
      uid: me.uid,
      timestamp: Date.now()
    };
    highlights.unshift(item);
    myU.highlights = highlights;
    try {
      await setDoc(doc(db, 'users', me.uid), { highlights }, { merge: true });
      window.showToast(`✨ Added to "${title}" Highlight!`);
      window.vbCloseHighlightModal();
      window.vbRenderProfileHighlights(me.uid);
    } catch (e) { window.showToast('Could not save highlight.'); }
  };

  window.vbRenderProfileHighlights = (uid) => {
    const bar = document.getElementById('profile-highlights-bar');
    if (!bar) return;
    const u = getUserByUid(uid);
    const list = Array.isArray(u.highlights) ? u.highlights : [];
    if (!list.length) { bar.classList.add('hidden'); bar.innerHTML = ''; return; }
    bar.classList.remove('hidden');
    bar.innerHTML = list.map((hl, i) => `
      <div class="vb-hl-item" onclick="window.vbPlayHighlight('${uid}',${i})">
        <div class="vb-hl-ring"><img src="${escHtml(hl.cover || hl.mediaUrl)}"></div>
        <span class="vb-hl-name">${escHtml(hl.title || 'Highlight')}</span>
      </div>`).join('');
  };

  window.vbPlayHighlight = (uid, idx) => {
    const u = getUserByUid(uid);
    const hl = (u.highlights || [])[idx];
    if (!hl) return;
    if (typeof window.vbOpenHighlightStories === 'function') {
      window.vbOpenHighlightStories(uid, [{
        id: hl.id, uid, mediaUrl: hl.mediaUrl, musicUrl: hl.musicUrl, musicName: hl.musicName, viewers: [], likes: []
      }]);
    }
  };

  /* =========================================================
     NEW IG UPDATE 3 & 4: PHOTO FILTERS + EDIT CAPTION + PIN POST
     ========================================================= */
  window.vbSelectedPhotoFilter = 'none';
  window.vbInitPreviewPhotoFilters = (isImage) => {
    const strip = document.getElementById('vb-photo-filter-strip');
    if (!strip) return;
    window.vbSelectedPhotoFilter = 'none';
    if (!isImage) { strip.classList.add('hidden'); return; }
    strip.classList.remove('hidden');
    strip.innerHTML = PHOTO_FILTERS.map((f, idx) =>
      `<button type="button" class="vb-filter-chip ${idx === 0 ? 'active' : ''}" onclick="window.vbSelectPhotoFilter('${f.id}',this)">${f.label}</button>`
    ).join('');
  };

  window.vbSelectPhotoFilter = (filterId, btn) => {
    window.vbSelectedPhotoFilter = filterId;
    document.querySelectorAll('#vb-photo-filter-strip .vb-filter-chip').forEach(b => b.classList.toggle('active', b === btn));
    const f = PHOTO_FILTERS.find(x => x.id === filterId) || PHOTO_FILTERS[0];
    const img = document.getElementById('preview-media-img');
    if (img) img.style.filter = f.css;
  };

  window.vbBakePhotoFilter = (file, filterId) => {
    const f = PHOTO_FILTERS.find(x => x.id === filterId);
    if (!f || f.css === 'none') return Promise.resolve(file);
    return new Promise((resolve) => {
      const r = new FileReader();
      r.onload = (ev) => {
        const img = new Image();
        img.onload = () => {
          try {
            const c = document.createElement('canvas');
            c.width = img.width; c.height = img.height;
            const ctx = c.getContext('2d');
            ctx.filter = f.css;
            ctx.drawImage(img, 0, 0);
            c.toBlob(b => resolve(b ? new File([b], file.name || 'filtered.jpg', { type: 'image/jpeg' }) : file), 'image/jpeg', 0.82);
          } catch (e) { resolve(file); }
        };
        img.onerror = () => resolve(file);
        img.src = ev.target.result;
      };
      r.onerror = () => resolve(file);
      r.readAsDataURL(file);
    });
  };

  let vbEditCapPostId = null;
  window.vbOpenEditCaption = (postId) => {
    const p = (window.allPosts || []).find(x => x.id === postId);
    if (!p) return;
    vbEditCapPostId = postId;
    document.getElementById('post-menu-modal')?.classList.add('hidden');
    const inp = document.getElementById('vb-edit-caption-input');
    if (inp) inp.value = p.caption || '';
    document.getElementById('vb-edit-caption-modal')?.classList.remove('hidden');
  };

  window.vbSaveEditedCaption = async () => {
    const txt = document.getElementById('vb-edit-caption-input')?.value.trim() ?? '';
    if (!vbEditCapPostId) return;
    try {
      await updateDoc(doc(db, 'posts', vbEditCapPostId), { caption: txt });
      const p = (window.allPosts || []).find(x => x.id === vbEditCapPostId);
      if (p) p.caption = txt;
      document.getElementById('vb-edit-caption-modal')?.classList.add('hidden');
      const card = document.querySelector(`.post-card[data-post-id="${vbEditCapPostId}"]`);
      if (card) { card.dataset.vbCardUpgraded = '0'; enhancePostCard(card); }
      window.showToast('✅ Caption updated!');
    } catch (e) { window.showToast('Could not update caption.'); }
  };

  window.vbTogglePinPost = async (postId) => {
    const me = auth.currentUser;
    if (!me || !postId) return;
    const myU = getUserByUid(me.uid);
    let pinned = Array.isArray(myU.pinnedPosts) ? [...myU.pinnedPosts] : [];
    const exists = pinned.includes(postId);
    if (!exists && pinned.length >= 3) return window.showToast('You can pin up to 3 posts on your profile.');
    pinned = exists ? pinned.filter(x => x !== postId) : [postId, ...pinned];
    myU.pinnedPosts = pinned;
    document.getElementById('post-menu-modal')?.classList.add('hidden');
    await setDoc(doc(db, 'users', me.uid), { pinnedPosts: pinned }, { merge: true }).catch(() => {});
    window.showToast(exists ? 'Post unpinned' : '📌 Post pinned to profile!');
    if (document.getElementById('profile-page')?.classList.contains('active')) window.viewProfile(me.uid);
  };

  /* =========================================================
     NEW IG UPDATE 5: INSTANT DARK/LIGHT MODE + ACTIVE NOW + QUICK REPLY
     ========================================================= */
  function applySavedTheme() {
    const isDark = localStorage.getItem('vb_dark_mode') === '1';
    document.body.classList.toggle('vb-dark-mode', isDark);
    const ic = document.getElementById('vb-theme-icon');
    if (ic) ic.className = isDark ? 'fa-solid fa-sun' : 'fa-regular fa-moon';
  }
  window.vbToggleDarkMode = () => {
    const next = !document.body.classList.contains('vb-dark-mode');
    localStorage.setItem('vb_dark_mode', next ? '1' : '0');
    applySavedTheme();
    window.showToast(next ? '🌙 Dark Gold Mode ON' : '☀️ Light Gold Mode ON');
  };
  applySavedTheme();

  // Instant Chat Send button & Quick-Reply chips
  window.vbHandleChatSendBtn = () => {
    const inp = document.getElementById('chat-input');
    if (!inp) return;
    if (!inp.value.trim()) inp.value = '❤️';
    if (typeof window.sendChatMessage === 'function') window.sendChatMessage();
    setTimeout(syncChatSendIcon, 60);
  };
  window.vbInstantQuickReply = (text) => {
    const inp = document.getElementById('chat-input');
    if (!inp) return;
    inp.value = text;
    if (typeof window.sendChatMessage === 'function') window.sendChatMessage();
    setTimeout(syncChatSendIcon, 60);
  };
  function syncChatSendIcon() {
    const inp = document.getElementById('chat-input');
    const btn = document.getElementById('vb-chat-send-btn');
    if (!inp || !btn) return;
    btn.innerHTML = inp.value.trim() ? '<i class="fa-solid fa-paper-plane"></i>' : '❤️';
  }
  function initChatUpgrades() {
    const inp = document.getElementById('chat-input');
    if (inp && !inp.dataset.vbChatBound) {
      inp.dataset.vbChatBound = '1';
      inp.addEventListener('input', syncChatSendIcon);
      syncChatSendIcon();
    }
    const area = document.getElementById('chat-messages-area');
    if (area && !area.dataset.vbReactReady) {
      area.dataset.vbReactReady = '1';
      let lastTap = 0;
      area.addEventListener('click', (e) => {
        const bubble = e.target.closest('.chat-bubble');
        if (!bubble || e.target.tagName === 'BUTTON') return;
        const now = Date.now();
        if (now - lastTap < 280) {
          let rx = bubble.querySelector('.vb-msg-react');
          if (rx) rx.remove();
          else { rx = document.createElement('span'); rx.className = 'vb-msg-react'; rx.textContent = '❤️'; bubble.appendChild(rx); }
        }
        lastTap = now;
      });
    }
    // Active Now indicator in chat header
    if (window.actChatU) {
      const u = getUserByUid(window.actChatU);
      const isOnline = u?.lastActiveAt && (Date.now() - Number(u.lastActiveAt)) < 300000;
      document.getElementById('chat-user-active-dot')?.classList.toggle('hidden', !isOnline);
      const stEl = document.getElementById('chat-user-status');
      if (stEl) stEl.textContent = isOnline ? 'Active now' : (u?.lastActiveAt ? `Active ${window.vbTimeAgo(u.lastActiveAt)} ago` : 'Vibely Chat');
    }
  }

  /* =========================================================
     SAVED / BOOKMARK + EXPLORE DISCOVERY + FEED CARDS + PTR + SHARE
     ========================================================= */
  function getSaveStoreKey() { return 'vb_saved_' + (auth.currentUser?.uid || 'guest'); }
  function getLocalSaves() {
    try { return JSON.parse(localStorage.getItem(getSaveStoreKey()) || '{"post":[],"reel":[]}'); }
    catch (e) { return { post: [], reel: [] }; }
  }
  window.vbIsSaved = (type, id) => (getLocalSaves()[type] || []).includes(id);

  window.vbHydrateSavedFromUserDoc = (d) => {
    if (!d) return;
    const store = getLocalSaves();
    let changed = false;
    if (Array.isArray(d.savedPosts)) {
      const merged = [...new Set([...d.savedPosts, ...(store.post || [])])];
      if (merged.length !== (store.post || []).length) { store.post = merged; changed = true; }
      else { store.post = d.savedPosts; }
    }
    if (Array.isArray(d.savedReels)) {
      const merged = [...new Set([...d.savedReels, ...(store.reel || [])])];
      if (merged.length !== (store.reel || []).length) { store.reel = merged; changed = true; }
      else { store.reel = d.savedReels; }
    }
    if (changed || Array.isArray(d.savedPosts) || Array.isArray(d.savedReels)) {
      try { localStorage.setItem(getSaveStoreKey(), JSON.stringify(store)); } catch (e) {}
    }
  };

  window.vbToggleSave = async (type, id, btnEl) => {
    const me = auth.currentUser;
    if (!me || !id) return;
    const store = getLocalSaves();
    store[type] = store[type] || [];
    const exists = store[type].includes(id);
    const applyBtn = (savedNow) => {
      if (!btnEl) return;
      const ic = btnEl.tagName === 'I' ? btnEl : btnEl.querySelector('i');
      if (ic) {
        ic.className = (savedNow ? 'fa-solid' : 'fa-regular') + ' fa-bookmark';
        if (btnEl.classList.contains('vb-bookmark-btn')) btnEl.classList.toggle('saved', savedNow);
        else ic.style.color = savedNow ? '#f6dc7a' : '#fff';
      }
      const sp = btnEl.querySelector?.('span');
      if (sp) sp.textContent = savedNow ? 'Saved' : 'Save';
    };
    const nextList = exists ? store[type].filter(x => x !== id) : [id, ...store[type]];
    const prevList = [...store[type]];
    store[type] = nextList;
    localStorage.setItem(getSaveStoreKey(), JSON.stringify(store));
    applyBtn(!exists);
    const field = type === 'reel' ? 'savedReels' : 'savedPosts';
    try {
      await setDoc(doc(db, 'users', me.uid), { [field]: exists ? arrayRemove(id) : arrayUnion(id) }, { merge: true });
      window.showToast(exists ? 'Removed from Saved' : '🔖 Saved to collection');
    } catch (e) {
      console.error('Save toggle failed:', e);
      store[type] = prevList;
      localStorage.setItem(getSaveStoreKey(), JSON.stringify(store));
      applyBtn(exists);
      window.showToast('Could not sync Saved item. Check connection.');
    }
  };

  function injectSavedTabOnProfile() {
    const tabs = document.getElementById('custom-profile-tabs');
    const profilePage = document.getElementById('profile-page');
    if (!tabs || !profilePage || document.getElementById('tab-saved')) return;
    const tab = document.createElement('div');
    tab.className = 'profile-tab';
    tab.id = 'tab-saved';
    tab.innerHTML = '<i class="fa-regular fa-bookmark"></i>';
    tab.onclick = () => window.vbOpenSavedTab();
    tabs.appendChild(tab);

    const grid = document.createElement('div');
    grid.className = 'profile-grid hidden';
    grid.id = 'profile-saved';
    profilePage.appendChild(grid);

    const origSwitch = window.switchProfileTab;
    window.switchProfileTab = async (t) => {
      document.getElementById('tab-saved')?.classList.remove('active');
      document.getElementById('profile-saved')?.classList.add('hidden');
      if (typeof origSwitch === 'function') await origSwitch(t);
    };
  }

  window.vbOpenSavedTab = () => {
    document.querySelectorAll('#custom-profile-tabs .profile-tab').forEach(x => x.classList.remove('active'));
    document.getElementById('tab-saved')?.classList.add('active');
    document.getElementById('profile-posts')?.classList.add('hidden');
    document.getElementById('profile-reels')?.classList.add('hidden');
    const grid = document.getElementById('profile-saved');
    if (!grid) return;
    grid.classList.remove('hidden');
    const saves = getLocalSaves();
    const items = [
      ...(saves.post || []).map(id => ({ type: 'post', data: (window.allPosts || []).find(p => p.id === id) })),
      ...(saves.reel || []).map(id => ({ type: 'reel', data: (window.allReelsGlobal || []).find(r => r.id === id) }))
    ].filter(x => x.data);

    if (!items.length) {
      grid.innerHTML = '<p style="grid-column:1/-1;text-align:center;padding:30px;color:#8892a6;">No saved posts or reels yet.</p>';
      return;
    }
    grid.innerHTML = '';
    items.forEach(({ type, data }) => {
      const div = document.createElement('div');
      div.className = 'grid-item';
      const isCloudVid = type === 'reel' && (data.mediaUrl || '').includes('cloudinary.com');
      const mediaHtml = type === 'reel' && !isCloudVid
        ? `<video class="vb-thumb-video" src="${escHtml(data.mediaUrl)}#t=0.1" muted playsinline webkit-playsinline preload="metadata" onloadeddata="try{if(this.currentTime===0)this.currentTime=0.1;}catch(e){}"></video>`
        : `<img src="${escHtml(type === 'reel' ? window.vbGetVideoPoster(data.mediaUrl) : data.mediaUrl)}" loading="lazy">`;
      div.innerHTML = `${mediaHtml}${type === 'reel' ? '<i class="fa-solid fa-play" style="position:absolute;top:6px;right:6px;color:#fff;font-size:12px;text-shadow:0 1px 3px #000;"></i>' : ''}`;
      div.onclick = () => type === 'reel' ? window.navigateTo('reels', data.id) : window.openPostViewer(data.id);
      grid.appendChild(div);
    });
  };

  window.vbExploreTab = 'foryou';
  window.vbRenderExplore = (qStr = '') => {
    const page = document.getElementById('explore-page');
    const def = document.getElementById('explore-default');
    const grid = document.getElementById('explore-grid');
    if (!page || !def || !grid) return;
    if (!document.getElementById('vb-explore-chips')) {
      const chips = document.createElement('div');
      chips.id = 'vb-explore-chips';
      chips.className = 'vb-explore-chips';
      chips.innerHTML = `
        <button type="button" class="vb-chip active" onclick="window.vbSetExploreTab('foryou',this)">✨ For You</button>
        <button type="button" class="vb-chip" onclick="window.vbSetExploreTab('reels',this)">🎬 Reels</button>
        <button type="button" class="vb-chip" onclick="window.vbSetExploreTab('photos',this)">📸 Photos</button>
        <button type="button" class="vb-chip" onclick="window.vbSetExploreTab('creators',this)">👤 Creators</button>`;
      page.insertBefore(chips, grid);
    }
    const q = (qStr || document.getElementById('exploreSearch')?.value || '').trim().toLowerCase();
    def.classList.add('hidden');
    grid.classList.remove('hidden');
    grid.innerHTML = '';

    const posts = (window.allPosts || []).filter(p => !q || (p.caption || '').toLowerCase().includes(q));
    const reels = (window.allReelsGlobal || []).filter(r => !q || (r.caption || '').toLowerCase().includes(q));
    const users = (window.allUsers || []).filter(u => u.uid !== auth.currentUser?.uid && (!q || (u.name || '').toLowerCase().includes(q)));

    if (window.vbExploreTab === 'creators' || (q && !q.startsWith('#') && users.length)) {
      users.slice(0, 18).forEach(u => {
        const d = document.createElement('div');
        d.className = 'grid-item';
        d.onclick = () => window.viewProfile(u.uid);
        d.innerHTML = `<img src="${escHtml(u.avatar || 'https://picsum.photos/200')}" loading="lazy"><div style="position:absolute;bottom:0;left:0;right:0;padding:4px 6px;background:linear-gradient(transparent,rgba(0,0,0,.8));color:#fff;font-size:10.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escHtml(u.name)}</div>`;
        grid.appendChild(d);
      });
      if (window.vbExploreTab === 'creators') return;
    }

    let items = [];
    if (window.vbExploreTab === 'reels') items = reels.map(r => ({ t: 'reel', d: r }));
    else if (window.vbExploreTab === 'photos') items = posts.map(p => ({ t: 'post', d: p }));
    else items = [...reels.map(r => ({ t: 'reel', d: r })), ...posts.map(p => ({ t: 'post', d: p }))];

    if (!items.length && !grid.children.length) {
      grid.innerHTML = '<p style="grid-column:1/-1;text-align:center;padding:34px;color:#8892a6;">No matching posts, reels, or creators.</p>';
      return;
    }
    items.slice(0, 45).forEach(({ t, d }) => {
      const cell = document.createElement('div');
      cell.className = 'grid-item';
      const isCloudVid = t === 'reel' && (d.mediaUrl || '').includes('cloudinary.com');
      const mediaHtml = t === 'reel' && !isCloudVid
        ? `<video class="vb-thumb-video" src="${escHtml(d.mediaUrl)}#t=0.1" muted playsinline webkit-playsinline preload="metadata" onloadeddata="try{if(this.currentTime===0)this.currentTime=0.1;}catch(e){}"></video>`
        : `<img src="${escHtml(t === 'reel' ? window.vbGetVideoPoster(d.mediaUrl) : d.mediaUrl)}" loading="lazy">`;
      cell.innerHTML = `${mediaHtml}${t === 'reel' ? '<i class="fa-solid fa-clapperboard" style="position:absolute;top:6px;right:6px;color:#fff;font-size:13px;text-shadow:0 1px 4px #000;"></i>' : ''}`;
      cell.onclick = () => t === 'reel' ? window.navigateTo('reels', d.id) : window.openPostViewer(d.id);
      grid.appendChild(cell);
    });
  };
  window.vbSetExploreTab = (tab, btn) => {
    window.vbExploreTab = tab;
    document.querySelectorAll('#vb-explore-chips .vb-chip').forEach(b => b.classList.toggle('active', b === btn));
    window.vbRenderExplore();
  };
  window.searchUsers = () => window.vbRenderExplore();

  function enhancePostCard(card) {
    if (!card || card.dataset.vbCardUpgraded === '1') return;
    const pid = card.getAttribute('data-post-id');
    if (!pid) return;
    card.dataset.vbCardUpgraded = '1';
    const post = (window.allPosts || []).find(p => p.id === pid);
    if (!post) return;

    const hiddenIds = JSON.parse(localStorage.getItem('vb_hidden_posts') || '[]');
    if (hiddenIds.includes(pid)) { card.style.display = 'none'; return; }

    const actions = card.querySelector('.post-actions');
    if (actions && !actions.querySelector('.vb-bookmark-btn')) {
      const isSaved = window.vbIsSaved('post', pid);
      const bm = document.createElement('i');
      bm.className = `${isSaved ? 'fa-solid saved' : 'fa-regular'} fa-bookmark vb-bookmark-btn`;
      bm.onclick = () => window.vbToggleSave('post', pid, bm);
      actions.appendChild(bm);
    }

    const cap = card.querySelector('.post-caption');
    if (cap && post.caption) {
      const u = getUserByUid(post.uid);
      const fullHtml = `<span style="font-weight:600;">${escHtml(u.name)}</span> ${window.vbFormatRichText(post.caption)}`;
      if (post.caption.length > 95) {
        const shortHtml = `<span style="font-weight:600;">${escHtml(u.name)}</span> ${window.vbFormatRichText(post.caption.slice(0, 92))}… <span class="vb-more-btn">more</span>`;
        cap.innerHTML = shortHtml;
        cap.querySelector('.vb-more-btn').onclick = () => { cap.innerHTML = fullHtml; };
      } else {
        cap.innerHTML = fullHtml;
      }
    }

    const likesEl = document.getElementById('likes-count-' + pid);
    const likes = Array.isArray(post.likes) ? post.likes : [];
    if (likesEl && likes.length > 0) {
      const firstU = getUserByUid(likes[0]);
      const avs = likes.slice(0, 3).map(id => `<img src="${escHtml(getUserByUid(id).avatar || 'https://picsum.photos/100')}">`).join('');
      likesEl.innerHTML = `<span class="vb-likers-row"><span class="vb-mini-avs">${avs}</span><span>Liked by <b>${escHtml(firstU.name)}</b>${likes.length > 1 ? ` and <b>${likes.length - 1} others</b>` : ''}</span></span>`;
    }
    const dateEl = card.lastElementChild;
    if (dateEl && post.timestamp) dateEl.textContent = window.vbTimeAgo(post.timestamp) + ' ago';
  }

  function initPullToRefresh() {
    const home = document.getElementById('home-page');
    if (!home || document.getElementById('vb-ptr-indicator')) return;
    const ptr = document.createElement('div');
    ptr.id = 'vb-ptr-indicator';
    ptr.innerHTML = '<i class="fa-solid fa-rotate fa-spin"></i> Refreshing feed...';
    const stories = document.getElementById('story-container');
    if (stories) home.insertBefore(ptr, stories);

    let startY = 0, pulling = false;
    home.addEventListener('touchstart', (e) => {
      if (home.scrollTop <= 2) { startY = e.touches[0].clientY; pulling = true; }
    }, { passive: true });
    home.addEventListener('touchmove', (e) => {
      if (!pulling) return;
      const dy = e.touches[0].clientY - startY;
      if (dy > 20 && home.scrollTop <= 2) ptr.style.height = Math.min(54, dy * 0.45) + 'px';
    }, { passive: true });
    home.addEventListener('touchend', () => {
      if (!pulling) return;
      pulling = false;
      if (parseInt(ptr.style.height, 10) >= 42) {
        ptr.style.height = '44px';
        (async () => {
          if (typeof window.vbRefreshFeedFromServer === 'function') await window.vbRefreshFeedFromServer(false);
          else if (typeof window.vbFillAllAdSlots === 'function') window.vbFillAllAdSlots();
          window.showToast('✨ Feed refreshed!');
          ptr.style.height = '0';
        })();
      } else ptr.style.height = '0';
    }, { passive: true });
  }

  window.vbShareLink = async (title, text) => {
    const url = window.location.href;
    if (navigator.share) {
      try { await navigator.share({ title, text, url }); return; } catch (e) {}
    }
    try { await navigator.clipboard.writeText(`${text} ${url}`); window.showToast('🔗 Link copied!'); }
    catch (e) { window.showToast('Link ready to share!'); }
  };

  function injectPostAndShareMenus() {
    const shareBox = document.querySelector('#share-modal .modal-content');
    if (shareBox && !shareBox.querySelector('.vb-share-quick-row')) {
      const row = document.createElement('div');
      row.className = 'vb-share-quick-row';
      row.innerHTML = `
        <button type="button" onclick="window.vbShareLink('Vibely','Check this out on Vibely!')"><i class="fa-solid fa-link"></i> Copy Link</button>
        <button type="button" onclick="window.vbShareLink('Vibely','Shared from Vibely')"><i class="fa-solid fa-share-nodes"></i> Share App</button>`;
      shareBox.appendChild(row);
    }
    const postMenu = document.querySelector('#post-menu-modal .modal-content');
    if (postMenu && !document.getElementById('vb-menu-pin-post')) {
      const pinBtn = document.createElement('button');
      pinBtn.id = 'vb-menu-pin-post';
      pinBtn.className = 'modal-option-btn';
      pinBtn.innerHTML = '<i class="fa-solid fa-thumbtack" style="width:22px;color:#c59b27;"></i> Pin / Unpin on Profile';
      pinBtn.onclick = () => window.vbTogglePinPost(window._vbLastMenuPostId);

      const editBtn = document.createElement('button');
      editBtn.id = 'vb-menu-edit-cap';
      editBtn.className = 'modal-option-btn';
      editBtn.innerHTML = '<i class="fa-regular fa-pen-to-square" style="width:22px;color:#c59b27;"></i> Edit Caption';
      editBtn.onclick = () => window.vbOpenEditCaption(window._vbLastMenuPostId);

      const hideBtn = document.createElement('button');
      hideBtn.id = 'vb-menu-hide-post';
      hideBtn.className = 'modal-option-btn';
      hideBtn.innerHTML = '<i class="fa-regular fa-eye-slash" style="width:22px;color:#64748b;"></i> Not Interested (Hide)';
      hideBtn.onclick = () => {
        if (window._vbLastMenuPostId) {
          const hidden = JSON.parse(localStorage.getItem('vb_hidden_posts') || '[]');
          hidden.push(window._vbLastMenuPostId);
          localStorage.setItem('vb_hidden_posts', JSON.stringify([...new Set(hidden)]));
          const c = document.querySelector(`.post-card[data-post-id="${window._vbLastMenuPostId}"]`);
          if (c) c.style.display = 'none';
        }
        window.closeModals();
        window.showToast('Post hidden from your feed');
      };

      const cancelBtn = postMenu.lastElementChild;
      postMenu.insertBefore(pinBtn, cancelBtn);
      postMenu.insertBefore(editBtn, cancelBtn);
      postMenu.insertBefore(hideBtn, cancelBtn);
    }
  }

  if (typeof window.openPostMenu === 'function') {
    const origMenu = window.openPostMenu;
    window.openPostMenu = (postId, ownerUid, isOwn) => {
      window._vbLastMenuPostId = postId;
      injectPostAndShareMenus();
      const pinBtn = document.getElementById('vb-menu-pin-post');
      const editBtn = document.getElementById('vb-menu-edit-cap');
      const hideBtn = document.getElementById('vb-menu-hide-post');
      if (pinBtn) pinBtn.style.display = isOwn ? 'flex' : 'none';
      if (editBtn) editBtn.style.display = isOwn ? 'flex' : 'none';
      if (hideBtn) hideBtn.style.display = isOwn ? 'none' : 'flex';
      origMenu(postId, ownerUid, isOwn);
    };
  }

  if (typeof window.navigateTo === 'function') {
    const origNav = window.navigateTo;
    window.navigateTo = (page, targetReelId = null) => {
      const homeActive = document.getElementById('home-page')?.classList.contains('active');
      if (page === 'home' && homeActive) {
        document.getElementById('home-page')?.scrollTo({ top: 0, behavior: 'smooth' });
      }
      origNav(page, targetReelId);
      if (page === 'explore') window.vbRenderExplore();
      if (page === 'messages') window.vbRenderNotesBar();
      if (page === 'notifications') { window.vbMarkAllNotifsRead(); window.vbRenderNotifications(); }
      if (page === 'chat') initChatUpgrades();
    };
  }

  let _vbMasterObsTimer = null;
  const vbMasterObs = new MutationObserver(() => {
    if (_vbMasterObsTimer) return;
    _vbMasterObsTimer = setTimeout(() => {
      _vbMasterObsTimer = null;
      document.querySelectorAll('video:not([data-vb-buf-ready="1"])').forEach(enhanceVideoElement);
      document.querySelectorAll('.post-card[data-post-id]:not([data-vb-card-upgraded="1"])').forEach(enhancePostCard);
      injectSavedTabOnProfile();
      injectPostAndShareMenus();
      const ac = document.getElementById('profile-action-container');
      const editAv = document.getElementById('edit-avatar-btn');
      if (ac && editAv && editAv.style.display !== 'none' && !document.getElementById('vb-share-profile-btn')) {
        const sp = document.createElement('button');
        sp.id = 'vb-share-profile-btn';
        sp.className = 'action-btn';
        sp.innerHTML = '<i class="fa-solid fa-share-nodes"></i> Share';
        sp.onclick = () => window.vbShareLink('My Vibely Profile', `Follow ${document.getElementById('profile-name')?.textContent || 'me'} on Vibely!`);
        ac.appendChild(sp);
      }
    }, 120);
  });
  vbMasterObs.observe(document.body, { childList: true, subtree: true });

  // Presence heartbeat for Instant Active Now indicator
  let presenceTimer = null;
  onAuthStateChanged(auth, (user) => {
    if (presenceTimer) { clearInterval(presenceTimer); presenceTimer = null; }
    if (user) {
      window.vbStartFixedNotifications(user);
      window.vbLoadWeeklyMission();
      initPullToRefresh();
      initChatUpgrades();
      const beat = () => { if (!document.hidden) setDoc(doc(db, 'users', user.uid), { lastActiveAt: Date.now() }, { merge: true }).catch(() => {}); };
      beat();
      presenceTimer = setInterval(beat, 300000);
    } else {
      window._vbStopNotifListener();
    }
  });
})();



// =========================================================================
// VIBELY ALGORITHM SILENT TRACKER & MANUAL PUSH RECEIVER BRIDGE
// (Zero visible UI changes — links directly with Vibely Algorithm app)
// =========================================================================
(function initVibelyAlgorithmBridge() {
  let algoPushQueue = [];
  let algoWatchMap = {}; // key: "reel:id" or "post:id" -> telemetry record
  let algoUserUnsub = null;
  let activeTrackers = new Map(); // videoEl -> { key, mediaId, mediaType, lastTick, dirty }
  let flushTimer = null;
  let totalWatchSec = 0;
  let currentScreenName = 'home';
  let currentActiveMediaId = null;

  function getMediaMeta(mediaType, mediaId) {
    const src = mediaType === 'reel'
      ? (window.allReelsGlobal || []).find(r => r.id === mediaId)
      : (window.allPosts || []).find(p => p.id === mediaId);
    const owner = src ? ((window.allUsers || []).find(u => (u.uid || u.id) === src.uid) || {}) : {};
    return {
      caption: String(src?.caption || '').slice(0, 120),
      mediaUrl: src?.mediaUrl || '',
      creatorUid: src?.uid || '',
      creatorName: owner.name || 'Creator'
    };
  }

  function ensureRecord(mediaType, mediaId) {
    const key = `${mediaType}:${mediaId}`;
    if (!algoWatchMap[key]) {
      const meta = getMediaMeta(mediaType, mediaId);
      algoWatchMap[key] = {
        mediaId,
        mediaType,
        caption: meta.caption,
        mediaUrl: meta.mediaUrl,
        creatorUid: meta.creatorUid,
        creatorName: meta.creatorName,
        watchSec: 0,
        gt3s: false,
        liked: false,
        commented: false,
        views: 1,
        pushedByAlgo: algoPushQueue.some(p => p.mediaId === mediaId && p.mediaType === mediaType),
        updatedAt: Date.now()
      };
    } else {
      algoWatchMap[key].updatedAt = Date.now();
    }
    return algoWatchMap[key];
  }

  function markPushQueueProgress(mediaType, mediaId, rec) {
    let changed = false;
    algoPushQueue = (algoPushQueue || []).map(item => {
      if (item && item.mediaId === mediaId && item.mediaType === mediaType) {
        const nextStatus = rec.gt3s ? 'engaged_3s' : 'delivered';
        const nextWatch = Math.max(Number(item.watchedSec || 0), Number(rec.watchSec || 0));
        if (
          !item.deliveredAt ||
          item.status !== nextStatus ||
          nextWatch > Number(item.watchedSec || 0) + 0.4 ||
          !!rec.liked !== !!item.liked ||
          !!rec.commented !== !!item.commented
        ) {
          changed = true;
          return {
            ...item,
            consumed: true,
            status: nextStatus,
            deliveredAt: item.deliveredAt || Date.now(),
            watchedSec: Number(nextWatch.toFixed(1)),
            gt3s: !!rec.gt3s,
            liked: !!rec.liked || !!item.liked,
            commented: !!rec.commented || !!item.commented,
            lastSeenAt: Date.now()
          };
        }
      }
      return item;
    });
    return changed;
  }

  let pendingQueueWrite = false;
  let algoDirty = false;
  let lastAlgoWriteAt = 0;
  function scheduleAlgoFlush(immediate = false) {
    algoDirty = true;
    const now = Date.now();
    if (immediate && (pendingQueueWrite || (now - lastAlgoWriteAt) >= 45000)) {
      clearTimeout(flushTimer);
      flushTimer = null;
      flushAlgoTelemetry();
      return;
    }
    if (flushTimer) return;
    flushTimer = setTimeout(() => {
      flushTimer = null;
      if (algoDirty) flushAlgoTelemetry();
    }, 180000);
  }

  async function flushAlgoTelemetry() {
    const user = auth.currentUser;
    if (!user) return;
    const recentWatches = Object.values(algoWatchMap)
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
      .slice(0, 50)
      .map(r => ({
        mediaId: r.mediaId,
        mediaType: r.mediaType,
        caption: r.caption || '',
        mediaUrl: r.mediaUrl || '',
        creatorUid: r.creatorUid || '',
        creatorName: r.creatorName || 'Creator',
        watchSec: Number((r.watchSec || 0).toFixed(1)),
        gt3s: !!r.gt3s,
        liked: !!r.liked,
        commented: !!r.commented,
        views: Number(r.views || 1),
        pushedByAlgo: !!r.pushedByAlgo,
        updatedAt: r.updatedAt || Date.now()
      }));

    const engaged3sCount = recentWatches.filter(r => r.gt3s).length;
    const payload = {
      lastActiveAt: Date.now(),
      algoTelemetry: {
        lastActiveAt: Date.now(),
        currentScreen: currentScreenName,
        currentMediaId: currentActiveMediaId,
        totalWatchSec: Number(totalWatchSec.toFixed(1)),
        engaged3sCount,
        totalTracked: recentWatches.length,
        recentWatches
      }
    };
    if (pendingQueueWrite) {
      payload.algoPushQueue = algoPushQueue.slice(0, 60);
      pendingQueueWrite = false;
    }
    try {
      algoDirty = false; lastAlgoWriteAt = Date.now();
      await setDoc(doc(db, 'users', user.uid), payload, { merge: true });
    } catch (e) {
      console.warn('Algo telemetry sync skipped:', e);
    }
  }

  // Expose priority helpers for loadReels & renderHomeFeed
  window.vbGetAlgoPushedIds = (mediaType, placement) => {
    return (algoPushQueue || [])
      .filter(p => p && !p.consumed && p.mediaType === mediaType && (p.placement === 'both' || p.placement === placement || !p.placement))
      .sort((a, b) => ((b.priorityWeight || 1) - (a.priorityWeight || 1)) || ((b.pushedAt || 0) - (a.pushedAt || 0)))
      .map(p => p.mediaId);
  };

  window.vbOrderReelsWithAlgo = (reelsList) => {
    const pushedIds = window.vbGetAlgoPushedIds('reel', 'reels');
    if (!pushedIds.length) return reelsList;
    const pushedReels = pushedIds.map(id => reelsList.find(r => r.id === id)).filter(Boolean);
    const rest = reelsList.filter(r => !pushedIds.includes(r.id));
    return [...pushedReels, ...rest];
  };

  window.vbGetAlgoHomePriorityMap = () => {
    const map = {};
    const items = (algoPushQueue || [])
      .filter(p => p && !p.consumed && (p.placement === 'both' || p.placement === 'home'))
      .sort((a, b) => ((b.priorityWeight || 1) - (a.priorityWeight || 1)) || ((b.pushedAt || 0) - (a.pushedAt || 0)));
    items.forEach((p, idx) => {
      map[`${p.mediaType}:${p.mediaId}`] = 1000 - idx;
    });
    return map;
  };

  // Record explicit interaction signals (like / comment / view)
  window.vbAlgoTrackSignal = (mediaType, mediaId, signal) => {
    if (!auth.currentUser || !mediaId) return;
    const rec = ensureRecord(mediaType, mediaId);
    if (signal === 'like') rec.liked = true;
    if (signal === 'unlike') rec.liked = false;
    if (signal === 'comment') rec.commented = true;
    if (markPushQueueProgress(mediaType, mediaId, rec)) pendingQueueWrite = true;
    scheduleAlgoFlush(true);
  };

  // Attach watch-time tracker to every Reel & Home Feed video silently
  function bindVideoWatchTracker(vid) {
    if (!vid || vid.dataset.vbAlgoTracked === '1') return;
    let mediaType = null, mediaId = null;
    if (vid.classList.contains('reel-video')) {
      mediaType = 'reel';
      mediaId = vid.closest('.reel-item')?.id?.replace('reel-item-', '') || null;
    } else if (vid.classList.contains('home-reel-video')) {
      mediaType = 'reel';
      mediaId = vid.getAttribute('data-reel-preview') || null;
    } else if (vid.classList.contains('post-media')) {
      mediaType = 'post';
      mediaId = vid.closest('.post-card')?.getAttribute('data-post-id') || null;
    }
    if (!mediaType || !mediaId) return;
    vid.dataset.vbAlgoTracked = '1';

    let startTs = null;
    let sessionAccum = 0;

    const commitDelta = (isEnd) => {
      if (startTs === null) return;
      const elapsed = Math.max(0, (Date.now() - startTs) / 1000);
      startTs = isEnd ? null : Date.now();
      if (elapsed < 0.15) return;
      sessionAccum += elapsed;
      totalWatchSec += elapsed;
      const rec = ensureRecord(mediaType, mediaId);
      const wasGt3 = rec.gt3s;
      rec.watchSec = Number(((rec.watchSec || 0) + elapsed).toFixed(1));
      if (rec.watchSec >= 3.0) rec.gt3s = true;
      currentActiveMediaId = `${mediaType}:${mediaId}`;
      if (markPushQueueProgress(mediaType, mediaId, rec)) pendingQueueWrite = true;
      scheduleAlgoFlush((!wasGt3 && rec.gt3s) || isEnd);
    };

    vid.addEventListener('play', () => {
      const rec = ensureRecord(mediaType, mediaId);
      if (sessionAccum === 0) rec.views = Number(rec.views || 0) + (rec.watchSec > 0 ? 1 : 0);
      startTs = Date.now();
      currentActiveMediaId = `${mediaType}:${mediaId}`;
      if (markPushQueueProgress(mediaType, mediaId, rec)) {
        pendingQueueWrite = true;
        scheduleAlgoFlush(false);
      }
      activeTrackers.set(vid, commitDelta);
    });

    vid.addEventListener('timeupdate', () => {
      if (startTs !== null && (Date.now() - startTs) >= 1500) {
        commitDelta(false);
      }
    });

    ['pause', 'ended'].forEach(ev => {
      vid.addEventListener(ev, () => {
        commitDelta(true);
        activeTrackers.delete(vid);
      });
    });
  }

  // Also track Home image post views (>3s visible on screen) silently
  let postViewTimers = new Map();
  const algoPostObserver = new IntersectionObserver((entries) => {
    if (!auth.currentUser) return;
    const homeActive = document.getElementById('home-page')?.classList.contains('active');
    entries.forEach(entry => {
      const pid = entry.target.getAttribute('data-post-id');
      if (!pid || entry.target.querySelector('video')) return;
      if (entry.isIntersecting && homeActive) {
        if (!postViewTimers.has(pid)) {
          postViewTimers.set(pid, Date.now());
          const rec = ensureRecord('post', pid);
          if (markPushQueueProgress('post', pid, rec)) pendingQueueWrite = true;
        }
      } else if (postViewTimers.has(pid)) {
        const elapsed = (Date.now() - postViewTimers.get(pid)) / 1000;
        postViewTimers.delete(pid);
        if (elapsed >= 0.8) {
          const rec = ensureRecord('post', pid);
          rec.watchSec = Number(((rec.watchSec || 0) + elapsed).toFixed(1));
          if (rec.watchSec >= 3.0) rec.gt3s = true;
          totalWatchSec += elapsed;
          if (markPushQueueProgress('post', pid, rec)) pendingQueueWrite = true;
          scheduleAlgoFlush(false);
        }
      }
    });
  }, { threshold: 0.65 });

  // Hook existing interactions without changing their visible behavior
  if (typeof window.toggleReelLike === 'function') {
    const _origRL = window.toggleReelLike;
    window.toggleReelLike = (reelId, btn) => {
      const wasLiked = btn?.querySelector('i')?.classList.contains('fa-solid');
      _origRL(reelId, btn);
      window.vbAlgoTrackSignal('reel', reelId, wasLiked ? 'unlike' : 'like');
    };
  }
  if (typeof window.togglePostLike === 'function') {
    const _origPL = window.togglePostLike;
    window.togglePostLike = async (postId, ownerUid, isCurrentlyLiked) => {
      await _origPL(postId, ownerUid, isCurrentlyLiked);
      window.vbAlgoTrackSignal('post', postId, isCurrentlyLiked ? 'unlike' : 'like');
    };
  }
  if (typeof window.vbSubmitPostComment === 'function') {
    const _origPC = window.vbSubmitPostComment;
    window.vbSubmitPostComment = async () => {
      const pid = window.actComId || document.querySelector('#comments-modal')?.dataset?.postId;
      await _origPC();
      if (pid) window.vbAlgoTrackSignal('post', pid, 'comment');
    };
  }
  if (typeof window.openComments === 'function') {
    const _origOC = window.openComments;
    window.openComments = async (postId, ownerUid) => {
      const m = document.getElementById('comments-modal');
      if (m) m.dataset.postId = postId;
      return _origOC(postId, ownerUid);
    };
  }
  if (typeof window.vbSubmitReelComment === 'function') {
    const _origRC = window.vbSubmitReelComment;
    window.vbSubmitReelComment = async () => {
      const rid = window.currentReelId;
      await _origRC();
      if (rid) window.vbAlgoTrackSignal('reel', rid, 'comment');
    };
    window.postReelComment = window.vbSubmitReelComment;
  }
  if (typeof window.navigateTo === 'function') {
    const _origNav = window.navigateTo;
    window.navigateTo = (page, targetReelId = null) => {
      activeTrackers.forEach(fn => fn(true));
      activeTrackers.clear();
      currentScreenName = page || 'home';
      _origNav(page, targetReelId);
      scheduleAlgoFlush(false);
    };
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      activeTrackers.forEach(fn => fn(true));
      activeTrackers.clear();
      scheduleAlgoFlush(true);
    }
  });

  // Watch DOM for dynamically rendered Reels & Feed videos/posts
  new MutationObserver(() => {
    document.querySelectorAll('video.reel-video, video.home-reel-video, video.post-media').forEach(bindVideoWatchTracker);
    document.querySelectorAll('.post-card[data-post-id]').forEach(card => {
      if (card.dataset.vbAlgoObs !== '1') {
        card.dataset.vbAlgoObs = '1';
        algoPostObserver.observe(card);
      }
    });
  }).observe(document.body, { childList: true, subtree: true });

  // Reuse single consolidated users/{uid} listener from loadAllData (saves 1 full realtime listener!)
  let algoHeartbeat = null;
  window._vbResetAlgoState = () => {
    if (algoUserUnsub) { algoUserUnsub(); algoUserUnsub = null; }
    if (algoHeartbeat) { clearInterval(algoHeartbeat); algoHeartbeat = null; }
    algoPushQueue = [];
    algoWatchMap = {};
    totalWatchSec = 0;
  };
  window._vbHandleAlgoUserData = (d) => {
    if (!d) return;
    const incomingQueue = Array.isArray(d.algoPushQueue) ? d.algoPushQueue : [];
    const prevPendingIds = new Set((algoPushQueue || []).filter(x => !x.consumed).map(x => x.id));
    const newPending = incomingQueue.filter(x => x && !x.consumed && !prevPendingIds.has(x.id));
    algoPushQueue = incomingQueue;

    // Hydrate local watch map once so history persists across reloads
    if (Object.keys(algoWatchMap).length === 0 && Array.isArray(d.algoTelemetry?.recentWatches)) {
      totalWatchSec = vbToNum(d.algoTelemetry.totalWatchSec, 0);
      d.algoTelemetry.recentWatches.forEach(r => {
        if (r && r.mediaId && r.mediaType) {
          algoWatchMap[`${r.mediaType}:${r.mediaId}`] = { ...r };
        }
      });
    }

    // If Admin pushed a brand-new item while user is on Home feed, update seamlessly
    if (newPending.length > 0 && document.getElementById('home-page')?.classList.contains('active')) {
      const hasHomePush = newPending.some(p => p.placement === 'home' || p.placement === 'both');
      if (hasHomePush && typeof window.renderHomeFeed === 'function') {
        try { window.renderHomeFeed(); } catch (e) {}
      }
    }
  };
  onAuthStateChanged(auth, (user) => {
    if (algoHeartbeat) { clearInterval(algoHeartbeat); algoHeartbeat = null; }
    if (!user) {
      window._vbResetAlgoState();
      return;
    }
    if (_vbOwnDocCache && _vbOwnDocCache.uid === user.uid && _vbOwnDocCache.data) {
      window._vbHandleAlgoUserData(_vbOwnDocCache.data);
    }
    // Quota-safe telemetry flush every 5 min ONLY if user had new watch activity
    algoHeartbeat = setInterval(() => {
      if (!document.hidden && algoDirty) flushAlgoTelemetry();
    }, 300000);
  });
})();


// (Creator Milestones upgraded & unified in VIBELY V3 MASTER UPDATE MODULE below)

// =========================================================================
// VIBELY POWERFUL VIDEO CACHE (LRU) & FULL OFFLINE MODE ENGINE
// - Dual-Layer Cache: Protected Offline Store + Auto-Cache LRU (180 MB cap)
// - Sequential 1-at-a-time Prefetch Queue (prevents Telegram Worker lag!)
// - Zero-Data Offline Library, Canvas Thumbnails & Fullscreen Offline Player
// =========================================================================
(function initVibelyOfflineAndCacheEngine() {
  const DB_NAME = 'vibely_offline_db';
  const DB_VERSION = 1;
  const STORE_OFFLINE = 'offlineVideos';
  const STORE_CACHE_META = 'autoCacheMeta';

  const OFFLINE_CACHE_NAME = 'vibely-offline-videos-v1';
  const AUTO_CACHE_NAME = 'vibely-video-cache-v1';

  const AUTO_CACHE_MAX_BYTES = 180 * 1024 * 1024; // 180 MB max auto-cache
  const AUTO_CACHE_MAX_ITEMS = 40;
  const MAX_SINGLE_AUTOCACHE_BYTES = 16 * 1024 * 1024;
  const BLOB_POOL_MAX = 12;

  const SVG_SOUND_ON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path></svg>';
  const SVG_SOUND_OFF = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><line x1="23" y1="9" x2="17" y2="15"></line><line x1="17" y1="9" x2="23" y2="15"></line></svg>';

  window._vbMediaRegistry = window._vbMediaRegistry || {};
  let dbPromise = null;
  let offlineMetaMap = new Map();
  let offlineUrlToKey = new Map();
  let activeDownloads = new Map();
  let blobPool = new Map();
  let prefetchQueue = [];
  let prefetchActive = false;
  let prefetchAbortCtrl = null;
  let drawerFilter = 'all';
  let currentPlayerKey = null;
  let currentPlayerBlobUrl = null;
  let pendingDeleteKey = null;

  function cleanUrl(url) {
    try {
      const u = new URL(url, window.location.href);
      u.hash = '';
      return u.toString();
    } catch (e) {
      return String(url || '').split('#')[0].trim();
    }
  }

  function fmtMB(bytes) {
    const b = Math.max(0, Number(bytes || 0));
    if (b >= 1024 * 1024) return (b / (1024 * 1024)).toFixed(1) + ' MB';
    return Math.max(1, Math.round(b / 1024)) + ' KB';
  }

  function escHtml(s) {
    return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve) => {
      if (!('indexedDB' in window)) return resolve(null);
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = (ev) => {
          const idb = ev.target.result;
          if (!idb.objectStoreNames.contains(STORE_OFFLINE)) {
            idb.createObjectStore(STORE_OFFLINE, { keyPath: 'key' });
          }
          if (!idb.objectStoreNames.contains(STORE_CACHE_META)) {
            idb.createObjectStore(STORE_CACHE_META, { keyPath: 'url' });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch (e) {
        resolve(null);
      }
    });
    return dbPromise;
  }

  async function idbGetAll(storeName) {
    const idb = await openDB();
    if (!idb) return [];
    return new Promise((resolve) => {
      try {
        const tx = idb.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => resolve([]);
      } catch (e) { resolve([]); }
    });
  }

  async function idbPut(storeName, record) {
    const idb = await openDB();
    if (!idb) return;
    return new Promise((resolve) => {
      try {
        const tx = idb.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).put(record);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch (e) { resolve(false); }
    });
  }

  async function idbDelete(storeName, key) {
    const idb = await openDB();
    if (!idb) return;
    return new Promise((resolve) => {
      try {
        const tx = idb.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).delete(key);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch (e) { resolve(false); }
    });
  }

  async function idbClear(storeName) {
    const idb = await openDB();
    if (!idb) return;
    return new Promise((resolve) => {
      try {
        const tx = idb.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).clear();
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch (e) { resolve(false); }
    });
  }

  function rememberBlobUrl(urlKey, blob) {
    const existing = blobPool.get(urlKey);
    if (existing) {
      existing.lastUsed = Date.now();
      return existing.blobUrl;
    }
    const blobUrl = URL.createObjectURL(blob);
    blobPool.set(urlKey, { blobUrl, lastUsed: Date.now() });

    if (blobPool.size > BLOB_POOL_MAX) {
      const sorted = Array.from(blobPool.entries()).sort((a, b) => a[1].lastUsed - b[1].lastUsed);
      for (const [k, entry] of sorted) {
        if (blobPool.size <= BLOB_POOL_MAX) break;
        const inUse = Array.from(document.querySelectorAll('video')).some(v => v.currentSrc === entry.blobUrl || v.src === entry.blobUrl);
        if (!inUse) {
          try { URL.revokeObjectURL(entry.blobUrl); } catch (e) {}
          blobPool.delete(k);
        }
      }
    }
    return blobUrl;
  }

  async function captureThumbFromBlob(blob) {
    return new Promise((resolve) => {
      let done = false;
      const finish = (val) => { if (!done) { done = true; resolve(val); } };
      const timer = setTimeout(() => finish(''), 3000);
      try {
        const url = URL.createObjectURL(blob);
        const v = document.createElement('video');
        v.muted = true;
        v.playsInline = true;
        v.preload = 'metadata';
        v.src = url;
        const grab = () => {
          try {
            const vw = v.videoWidth || 160;
            const vh = v.videoHeight || 220;
            const scale = Math.min(1, 200 / Math.max(vw, vh));
            const c = document.createElement('canvas');
            c.width = Math.max(60, Math.round(vw * scale));
            c.height = Math.max(60, Math.round(vh * scale));
            c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
            const dataUrl = c.toDataURL('image/jpeg', 0.68);
            clearTimeout(timer);
            URL.revokeObjectURL(url);
            finish(dataUrl);
          } catch (e) {
            clearTimeout(timer);
            URL.revokeObjectURL(url);
            finish('');
          }
        };
        v.onloadeddata = () => {
          try {
            if (v.duration && isFinite(v.duration) && v.duration > 0.25) {
              v.onseeked = grab;
              v.currentTime = 0.12;
            } else { grab(); }
          } catch (e) { grab(); }
        };
        v.onerror = () => { clearTimeout(timer); URL.revokeObjectURL(url); finish(''); };
        v.load();
      } catch (e) {
        clearTimeout(timer);
        finish('');
      }
    });
  }

  async function enforceAutoCacheLRU() {
    if (!('caches' in window)) return;
    const list = await idbGetAll(STORE_CACHE_META);
    let totalBytes = list.reduce((acc, it) => acc + Number(it.size || 0), 0);
    if (totalBytes <= AUTO_CACHE_MAX_BYTES && list.length <= AUTO_CACHE_MAX_ITEMS) return;

    list.sort((a, b) => Number(a.lastAccessedAt || 0) - Number(b.lastAccessedAt || 0));
    const cache = await caches.open(AUTO_CACHE_NAME);
    let count = list.length;

    for (const item of list) {
      if (totalBytes <= AUTO_CACHE_MAX_BYTES && count <= AUTO_CACHE_MAX_ITEMS) break;
      await cache.delete(item.url).catch(() => {});
      await idbDelete(STORE_CACHE_META, item.url);
      totalBytes -= Number(item.size || 0);
      count--;
    }
  }

  async function getCachedResponse(url) {
    if (!('caches' in window) || !url) return null;
    const cUrl = cleanUrl(url);
    try {
      const offCache = await caches.open(OFFLINE_CACHE_NAME);
      const offHit = await offCache.match(cUrl);
      if (offHit) return { response: offHit, source: 'offline' };

      const autoCache = await caches.open(AUTO_CACHE_NAME);
      const autoHit = await autoCache.match(cUrl);
      if (autoHit) {
        idbPut(STORE_CACHE_META, {
          url: cUrl,
          lastAccessedAt: Date.now(),
          size: parseInt(autoHit.headers.get('Content-Length') || '0', 10) || 0,
          cachedAt: Date.now()
        }).catch(() => {});
        return { response: autoHit, source: 'cache' };
      }
    } catch (e) {}
    return null;
  }

  async function fetchAndStoreInAutoCache(rawUrl, signal) {
    if (!('caches' in window) || !rawUrl || !navigator.onLine) return false;
    const cUrl = cleanUrl(rawUrl);
    if (!/^https?:\/\//i.test(cUrl)) return false;

    const existing = await getCachedResponse(cUrl);
    if (existing) return true;

    const res = await fetch(cUrl, { signal, credentials: 'omit' });
    if (!res || !res.ok || res.status !== 200 || res.type === 'opaque') return false;

    const contentLen = parseInt(res.headers.get('Content-Length') || '0', 10);
    if (contentLen && contentLen > MAX_SINGLE_AUTOCACHE_BYTES) return false;

    const blob = await res.blob();
    if (!blob || blob.size === 0 || blob.size > MAX_SINGLE_AUTOCACHE_BYTES) return false;

    const contentType = res.headers.get('Content-Type') || blob.type || 'video/mp4';
    const cacheRes = new Response(blob, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Length': String(blob.size),
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'public, max-age=31536000, immutable'
      }
    });
    const cache = await caches.open(AUTO_CACHE_NAME);
    await cache.put(cUrl, cacheRes);
    await idbPut(STORE_CACHE_META, { url: cUrl, size: blob.size, cachedAt: Date.now(), lastAccessedAt: Date.now() });
    await enforceAutoCacheLRU();
    return true;
  }

  async function pumpPrefetchQueue() {
    if (prefetchActive || !navigator.onLine) return;
    const nextUrl = prefetchQueue.shift();
    if (!nextUrl) return;

    prefetchActive = true;
    prefetchAbortCtrl = new AbortController();
    try {
      const ok = await fetchAndStoreInAutoCache(nextUrl, prefetchAbortCtrl.signal);
      if (ok) markCachedBadgesForUrl(nextUrl);
    } catch (e) {
      // Aborted when user swiped quickly — normal
    } finally {
      prefetchAbortCtrl = null;
      prefetchActive = false;
      if (prefetchQueue.length) {
        setTimeout(pumpPrefetchQueue, 250);
      }
    }
  }

  function markCachedBadgesForUrl(url) {
    const cUrl = cleanUrl(url);
    Object.entries(window._vbMediaRegistry || {}).forEach(([key, meta]) => {
      if (cleanUrl(meta?.mediaUrl) === cUrl) {
        document.querySelectorAll(`[data-vb-cache-tag="${key}"]`).forEach(el => {
          if (!el.textContent.includes('Offline')) {
            el.textContent = '⚡ Cached';
          }
          el.classList.remove('hidden');
        });
      }
    });
  }

  /* =========================================================
     PUBLIC: window.vbVideoCache
     ========================================================= */
  window.vbVideoCache = {
    async resolvePlaybackUrl(rawUrl) {
      const cUrl = cleanUrl(rawUrl);
      if (!cUrl) return { url: rawUrl, source: 'network' };
      if (blobPool.has(cUrl)) {
        const entry = blobPool.get(cUrl);
        entry.lastUsed = Date.now();
        return { url: entry.blobUrl, source: 'memory' };
      }
      const hit = await getCachedResponse(cUrl);
      if (hit) {
        const blob = await hit.response.blob();
        if (blob && blob.size > 0) {
          const bUrl = rememberBlobUrl(cUrl, blob);
          return { url: bUrl, source: hit.source };
        }
      }
      return { url: cUrl, source: 'network' };
    },

    async attachAndPlay(videoEl, rawUrl, opts = {}) {
      if (!videoEl || !rawUrl) return;
      const cUrl = cleanUrl(rawUrl);
      const token = String(Date.now()) + Math.random();
      videoEl.dataset.vbAttachToken = token;

      // Landscape auto-fit helper (prevents cropping horizontal videos in Reels)
      if (!videoEl.dataset.vbOrientBound) {
        videoEl.dataset.vbOrientBound = '1';
        videoEl.addEventListener('loadedmetadata', () => {
          if (videoEl.videoWidth && videoEl.videoHeight) {
            videoEl.classList.toggle('is-landscape', videoEl.videoWidth > videoEl.videoHeight);
          }
        });
      }

      const resolved = await window.vbVideoCache.resolvePlaybackUrl(cUrl);
      if (videoEl.dataset.vbAttachToken !== token) return;

      if (resolved.source !== 'network') {
        markCachedBadgesForUrl(cUrl);
        if (opts.mediaKey) {
          document.querySelectorAll(`[data-vb-cache-tag="${opts.mediaKey}"]`).forEach(el => {
            el.textContent = resolved.source === 'offline' ? '✓ Offline' : '⚡ Cached';
            el.classList.remove('hidden');
          });
        }
      }

      if (videoEl.getAttribute('src') !== resolved.url) {
        videoEl.setAttribute('src', resolved.url);
        videoEl.load();
      }

      const playPromise = videoEl.play();
      if (playPromise !== undefined) {
        playPromise.catch(() => {
          if (opts.isReel) {
            videoEl.muted = true;
            if (typeof opts.onPlayingFallbackMute === 'function') opts.onPlayingFallbackMute();
            videoEl.play().catch(() => {});
          }
        });
      }

      // If streamed from Telegram Worker, wait briefly for smooth playback then auto-cache once
      if (resolved.source === 'network' && navigator.onLine) {
        const delay = Number(opts.autoCacheDelayMs || 1000);
        clearTimeout(videoEl._vbCacheWarmTimer);
        videoEl._vbCacheWarmTimer = setTimeout(() => {
          if (!videoEl.paused) {
            window.vbVideoCache.warmCacheBackground(cUrl);
          }
        }, delay);
      }
    },

    warmCacheBackground(rawUrl) {
      const cUrl = cleanUrl(rawUrl);
      if (!cUrl || !navigator.onLine) return;
      if (prefetchQueue.includes(cUrl)) return;
      prefetchQueue.push(cUrl);
      pumpPrefetchQueue();
    },

    prefetchSequence(urls) {
      if (!Array.isArray(urls) || !navigator.onLine) return;
      const cleaned = urls.map(cleanUrl).filter(Boolean);
      // Cancel stale prefetches when user scrolls fast to save Telegram bandwidth!
      if (prefetchAbortCtrl) {
        try { prefetchAbortCtrl.abort(); } catch (e) {}
        prefetchAbortCtrl = null;
      }
      prefetchQueue = cleaned.slice(0, 2);
      pumpPrefetchQueue();
    },

    async getAutoCacheStats() {
      const list = await idbGetAll(STORE_CACHE_META);
      const totalBytes = list.reduce((sum, x) => sum + Number(x.size || 0), 0);
      return { count: list.length, bytes: totalBytes };
    },

    async clearAutoCache() {
      if (prefetchAbortCtrl) {
        try { prefetchAbortCtrl.abort(); } catch (e) {}
      }
      prefetchQueue = [];
      if ('caches' in window) {
        await caches.delete(AUTO_CACHE_NAME).catch(() => {});
      }
      await idbClear(STORE_CACHE_META);
      blobPool.forEach((entry, k) => {
        if (!offlineUrlToKey.has(k)) {
          try { URL.revokeObjectURL(entry.blobUrl); } catch (e) {}
          blobPool.delete(k);
        }
      });
      document.querySelectorAll('.vb-ol-cache-tag').forEach(el => {
        if (!el.textContent.includes('Offline')) el.classList.add('hidden');
      });
      if (window.showToast) window.showToast('✅ Auto-cache cleared (saved offline videos are protected).');
      if (window.vbOffline) window.vbOffline.renderDrawer();
    }
  };

  /* =========================================================
     PUBLIC: window.vbOffline (Permanent Saved Videos + Offline Player)
     ========================================================= */
  async function loadOfflineMetadata() {
    const items = await idbGetAll(STORE_OFFLINE);
    offlineMetaMap.clear();
    offlineUrlToKey.clear();
    items.sort((a, b) => Number(b.savedAt || 0) - Number(a.savedAt || 0));
    items.forEach(it => {
      offlineMetaMap.set(it.key, it);
      if (it.mediaUrl) offlineUrlToKey.set(cleanUrl(it.mediaUrl), it.key);
    });
    updateOfflineBadges();
    window.vbOffline.refreshAllButtons();
  }

  function updateOfflineBadges() {
    const count = offlineMetaMap.size;
    const sideBadge = document.getElementById('vb-offline-side-badge');
    if (sideBadge) sideBadge.textContent = String(count);
    const reelsBadge = document.getElementById('vb-reels-offline-badge');
    if (reelsBadge) reelsBadge.textContent = String(count);

    const screenLbl = document.getElementById('offline-saved-count-label');
    if (screenLbl) screenLbl.textContent = String(count);

    const menuLbl = document.getElementById('vb-menu-offline-count');
    if (menuLbl) menuLbl.textContent = count > 0 ? `${count} saved` : '';

    syncSideButtonVisibility();
  }

  function syncSideButtonVisibility() {
    const sideBtn = document.getElementById('vb-offline-side-btn');
    if (!sideBtn) return;
    const authVisible = !document.getElementById('auth-screen')?.classList.contains('hidden');
    const drawerOpen = !!document.getElementById('vb-offline-drawer')?.classList.contains('show');
    const playerOpen = !!document.getElementById('vb-offline-player')?.classList.contains('show');
    const walletOpen = !!document.getElementById('ultra-wallet-page')?.classList.contains('show');
    const storyOpen = !document.getElementById('story-viewer')?.classList.contains('hidden');
    const shutdownOpen = !!document.getElementById('maintenance-screen')?.classList.contains('show');
    const anyModal = Array.from(document.querySelectorAll('.modal-overlay')).some(m => !m.classList.contains('hidden'));
    const chatActive = !!document.getElementById('chat-page')?.classList.contains('active');
    const shouldHide = authVisible || drawerOpen || playerOpen || walletOpen || storyOpen || shutdownOpen || anyModal || chatActive;
    sideBtn.classList.toggle('hidden', shouldHide);
  }

  function syncOfflineNetStatusPill() {
    const el = document.getElementById('vb-od-net-status');
    if (!el) return;
    const online = navigator.onLine;
    el.className = 'vb-od-net-pill ' + (online ? 'is-online' : 'is-offline');
    el.textContent = online ? '● Online' : '● Offline • Zero-Data Mode';
  }

  function updateButtonsForKey(key) {
    const isSaved = offlineMetaMap.has(key);
    const dl = activeDownloads.get(key);

    document.querySelectorAll(`[data-vb-ol-btn="${key}"]`).forEach(btn => {
      btn.classList.remove('is-saved', 'is-downloading');
      const isRail = btn.classList.contains('vb-reel-offline-action');
      if (dl) {
        btn.classList.add('is-downloading');
        if (isRail) {
          btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i><span>${dl.pct}%</span>`;
        } else {
          btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i><span>${dl.pct}% Saving...</span>`;
        }
      } else if (isSaved) {
        btn.classList.add('is-saved');
        if (isRail) {
          btn.innerHTML = `<i class="fa-solid fa-circle-check"></i><span>Saved</span>`;
        } else if (btn.classList.contains('vb-reel-offline-pill')) {
          btn.innerHTML = `<i class="fa-solid fa-circle-check"></i><span>Saved Offline</span>`;
        } else {
          btn.innerHTML = `<i class="fa-solid fa-circle-check"></i><span>Saved (Play)</span>`;
        }
      } else {
        if (isRail) {
          btn.innerHTML = `<i class="fa-solid fa-cloud-arrow-down"></i><span>Offline</span>`;
        } else if (btn.classList.contains('vb-reel-offline-pill')) {
          btn.innerHTML = `<i class="fa-solid fa-cloud-arrow-down"></i><span>Save Offline</span>`;
        } else {
          btn.innerHTML = `<i class="fa-solid fa-cloud-arrow-down"></i><span>Offline</span>`;
        }
      }
    });

    document.querySelectorAll(`[data-vb-ol-bar="${key}"]`).forEach(bar => {
      const prog = bar.querySelector('.vb-ol-prog');
      const fill = bar.querySelector('.vb-ol-prog-fill');
      const hint = bar.querySelector('.vb-ol-bar-hint');
      if (prog && fill) {
        if (dl) {
          prog.classList.add('show');
          fill.style.width = `${dl.pct}%`;
        } else {
          prog.classList.remove('show');
          fill.style.width = '0%';
        }
      }
      if (hint) {
        hint.textContent = dl
          ? `Downloading (${dl.pct}%)...`
          : (isSaved ? 'Ready for offline playback ✓' : 'Save to watch without data');
      }
    });
  }

  window.vbOffline = {
    registerMedia(mediaType, mediaId, meta) {
      if (!mediaId || !meta?.mediaUrl) return;
      const key = `${mediaType}:${mediaId}`;
      window._vbMediaRegistry[key] = {
        key,
        mediaId,
        mediaType,
        mediaUrl: cleanUrl(meta.mediaUrl),
        caption: String(meta.caption || '').slice(0, 220),
        creatorName: meta.creatorName || 'Creator',
        creatorAvatar: meta.creatorAvatar || ''
      };
    },

    isSaved(mediaType, mediaId) {
      return offlineMetaMap.has(`${mediaType}:${mediaId}`);
    },

    refreshAllButtons() {
      const keys = new Set([
        ...Object.keys(window._vbMediaRegistry || {}),
        ...Array.from(offlineMetaMap.keys()),
        ...Array.from(activeDownloads.keys())
      ]);
      keys.forEach(updateButtonsForKey);
    },

    refreshAllBadges() {
      updateOfflineBadges();
    },

    handleButtonClick(mediaType, mediaId) {
      const key = `${mediaType}:${mediaId}`;
      if (offlineMetaMap.has(key)) {
        window.vbOffline.openDrawer();
        window.vbOffline.playOfflineVideo(key);
        return;
      }
      if (activeDownloads.has(key)) {
        if (window.showToast) window.showToast('⏳ Saving video for offline playback...');
        return;
      }
      let meta = window._vbMediaRegistry[key];
      if (!meta) {
        const src = mediaType === 'reel'
          ? (window.allReelsGlobal || []).find(r => r.id === mediaId)
          : (window.allPosts || []).find(p => p.id === mediaId);
        if (src) {
          const owner = (window.allUsers || []).find(u => (u.uid || u.id) === src.uid) || {};
          window.vbOffline.registerMedia(mediaType, mediaId, {
            mediaUrl: src.mediaUrl,
            caption: src.caption || '',
            creatorName: owner.name || 'Creator',
            creatorAvatar: owner.avatar || ''
          });
          meta = window._vbMediaRegistry[key];
        }
      }
      if (!meta || !meta.mediaUrl) {
        if (window.showToast) window.showToast('Video link unavailable.');
        return;
      }
      window.vbOffline.saveVideo(meta);
    },

    async saveVideo(meta) {
      if (!meta || !meta.mediaUrl) return;
      const key = meta.key || `${meta.mediaType || 'reel'}:${meta.mediaId}`;
      const cUrl = cleanUrl(meta.mediaUrl);
      if (offlineMetaMap.has(key) || activeDownloads.has(key)) return;

      const controller = new AbortController();
      activeDownloads.set(key, { pct: 1, controller });
      updateButtonsForKey(key);
      if (window.showToast) window.showToast('📥 Saving video offline...');

      try {
        let blob = null;
        let contentType = 'video/mp4';

        // Instant zero-data copy if already inside auto-cache!
        if ('caches' in window) {
          const autoCache = await caches.open(AUTO_CACHE_NAME);
          const autoHit = await autoCache.match(cUrl);
          if (autoHit) {
            contentType = autoHit.headers.get('Content-Type') || 'video/mp4';
            blob = await autoHit.blob();
          }
        }

        if (!blob) {
          if (!navigator.onLine) {
            throw new Error('OFFLINE_NO_CACHE');
          }
          const res = await fetch(cUrl, { signal: controller.signal, credentials: 'omit' });
          if (!res || !res.ok) throw new Error('HTTP_' + (res?.status || 'ERR'));
          contentType = res.headers.get('Content-Type') || 'video/mp4';
          const total = parseInt(res.headers.get('Content-Length') || '0', 10);

          if (res.body && typeof res.body.getReader === 'function') {
            const reader = res.body.getReader();
            const chunks = [];
            let received = 0;
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              chunks.push(value);
              received += value.byteLength;
              const pct = total > 0 ? Math.min(99, Math.round((received / total) * 100)) : Math.min(95, Math.round(received / (1024 * 60)));
              activeDownloads.set(key, { pct, controller });
              updateButtonsForKey(key);
            }
            blob = new Blob(chunks, { type: contentType });
          } else {
            blob = await res.blob();
          }
        }

        if (!blob || blob.size === 0) throw new Error('EMPTY_VIDEO');

        // Store permanently inside protected offline Cache API bucket
        const offCache = await caches.open(OFFLINE_CACHE_NAME);
        await offCache.put(
          cUrl,
          new Response(blob, {
            status: 200,
            headers: {
              'Content-Type': contentType,
              'Content-Length': String(blob.size),
              'Accept-Ranges': 'bytes',
              'Cache-Control': 'public, max-age=31536000, immutable'
            }
          })
        );

        const thumbDataUrl = await captureThumbFromBlob(blob);
        const record = {
          key,
          mediaId: meta.mediaId,
          mediaType: meta.mediaType || 'reel',
          mediaUrl: cUrl,
          caption: meta.caption || '',
          creatorName: meta.creatorName || 'Creator',
          creatorAvatar: meta.creatorAvatar || '',
          thumbDataUrl,
          size: blob.size,
          savedAt: Date.now()
        };

        await idbPut(STORE_OFFLINE, record);
        offlineMetaMap.set(key, record);
        offlineUrlToKey.set(cUrl, key);
        rememberBlobUrl(cUrl, blob);

        if (window.showToast) window.showToast(`✅ Saved offline (${fmtMB(blob.size)})! Watch without data.`);
      } catch (e) {
        console.error('Offline save failed:', e);
        if (e?.message === 'OFFLINE_NO_CACHE') {
          if (window.showToast) window.showToast('⚠️ Cannot save new videos while offline.');
        } else {
          if (window.showToast) window.showToast('❌ Offline save failed (CORS or network error). Check Worker CORS headers.');
        }
      } finally {
        activeDownloads.delete(key);
        updateButtonsForKey(key);
        updateOfflineBadges();
        if (document.getElementById('vb-offline-drawer')?.classList.contains('show')) {
          window.vbOffline.renderDrawer();
        }
      }
    },

    async removeVideo(key) {
      const rec = offlineMetaMap.get(key);
      if (!rec) return;
      if ('caches' in window && rec.mediaUrl) {
        const offCache = await caches.open(OFFLINE_CACHE_NAME);
        await offCache.delete(cleanUrl(rec.mediaUrl)).catch(() => {});
      }
      await idbDelete(STORE_OFFLINE, key);
      offlineMetaMap.delete(key);
      if (rec.mediaUrl) offlineUrlToKey.delete(cleanUrl(rec.mediaUrl));
      pendingDeleteKey = null;
      updateButtonsForKey(key);
      updateOfflineBadges();
      window.vbOffline.renderDrawer();
      if (window.showToast) window.showToast('🗑️ Offline video deleted.');
    },

    requestDelete(key) {
      pendingDeleteKey = key;
      window.vbOffline.renderDrawer();
    },

    cancelDelete() {
      pendingDeleteKey = null;
      window.vbOffline.renderDrawer();
    },

    setFilter(f, btn) {
      drawerFilter = f || 'all';
      document.querySelectorAll('.vb-od-filter-btn').forEach(b => b.classList.toggle('active', b === btn));
      window.vbOffline.renderDrawer();
    },

    openDrawer() {
      if (typeof window.vbStopAllMedia === 'function') window.vbStopAllMedia(null);
      syncOfflineNetStatusPill();
      document.getElementById('vb-offline-drawer')?.classList.add('show');
      pendingDeleteKey = null;
      window.vbOffline.renderDrawer();
      if (typeof window.vbSyncNativeLayerLock === 'function') window.vbSyncNativeLayerLock();
      syncSideButtonVisibility();
    },

    closeDrawer() {
      document.getElementById('vb-offline-drawer')?.classList.remove('show');
      if (typeof window.vbSyncNativeLayerLock === 'function') window.vbSyncNativeLayerLock();
      syncSideButtonVisibility();
    },

    async renderDrawer() {
      syncOfflineNetStatusPill();
      const listEl = document.getElementById('vb-offline-list');
      const savedStatEl = document.getElementById('vb-od-saved-stat');
      const cacheStatEl = document.getElementById('vb-od-cache-stat');
      if (!listEl) return;

      const allItems = Array.from(offlineMetaMap.values()).sort((a, b) => Number(b.savedAt || 0) - Number(a.savedAt || 0));
      const savedBytes = allItems.reduce((sum, x) => sum + Number(x.size || 0), 0);
      if (savedStatEl) savedStatEl.textContent = `${allItems.length} videos • ${fmtMB(savedBytes)}`;

      if (cacheStatEl && window.vbVideoCache) {
        const cs = await window.vbVideoCache.getAutoCacheStats();
        cacheStatEl.textContent = `${cs.count} videos • ${fmtMB(cs.bytes)}`;
      }

      const filtered = drawerFilter === 'all' ? allItems : allItems.filter(it => it.mediaType === drawerFilter);
      if (!filtered.length) {
        listEl.innerHTML = `
          <div class="vb-od-empty">
            <svg width="42" height="42" viewBox="0 0 24 24" fill="none" stroke="#c59b27" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
              <polyline points="7 10 12 15 17 10"></polyline>
              <line x1="12" y1="15" x2="12" y2="3"></line>
            </svg>
            <strong>No Offline Videos Saved Yet</strong>
            <p>Tap the <b>Offline</b> button on any Reel or Feed Video to save it here and watch anytime without internet.</p>
          </div>`;
        return;
      }

      listEl.innerHTML = filtered.map(it => {
        const dt = it.savedAt ? new Date(it.savedAt).toLocaleDateString('en-IN') : '';
        const isConfirm = pendingDeleteKey === it.key;
        const safeKey = it.key.replace(/'/g, "\\'");
        const thumbHtml = it.thumbDataUrl
          ? `<img src="${escHtml(it.thumbDataUrl)}" alt="">`
          : `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>`;
        return `
          <div class="vb-od-card">
            <div class="vb-od-thumb-wrap" onclick="window.vbOffline.playOfflineVideo('${safeKey}')">
              ${thumbHtml}
              <div class="vb-od-play-overlay">
                <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>
              </div>
              <span class="vb-od-type-chip">${it.mediaType === 'reel' ? 'REEL' : 'VIDEO'}</span>
            </div>
            <div class="vb-od-meta">
              <div class="vb-od-creator">${escHtml(it.creatorName || 'Creator')}</div>
              <div class="vb-od-cap">${escHtml(it.caption || 'Saved Offline Video')}</div>
              <div class="vb-od-sub">${fmtMB(it.size)}${dt ? ' • ' + dt : ''}</div>
              ${isConfirm ? `
                <div class="vb-od-confirm-row">
                  <span>Delete video?</span>
                  <button type="button" class="vb-od-del-btn" onclick="window.vbOffline.removeVideo('${safeKey}')">Yes</button>
                  <button type="button" class="vb-od-play-btn" style="background:#e2e8f0;color:#1e293b;" onclick="window.vbOffline.cancelDelete()">No</button>
                </div>` : `
                <div class="vb-od-actions">
                  <button type="button" class="vb-od-play-btn" onclick="window.vbOffline.playOfflineVideo('${safeKey}')">▶ Play</button>
                  <button type="button" class="vb-od-del-btn" onclick="window.vbOffline.requestDelete('${safeKey}')">Delete</button>
                </div>`}
            </div>
          </div>`;
      }).join('');
    },

    async playOfflineVideo(key) {
      const rec = offlineMetaMap.get(key);
      if (!rec) return;
      if (!('caches' in window)) return;

      const offCache = await caches.open(OFFLINE_CACHE_NAME);
      const hit = await offCache.match(cleanUrl(rec.mediaUrl));
      if (!hit) {
        if (window.showToast) window.showToast('⚠️ Video file missing from cache. Please save it again.');
        return;
      }

      if (typeof window.vbStopAllMedia === 'function') window.vbStopAllMedia(null);
      if (currentPlayerBlobUrl) {
        try { URL.revokeObjectURL(currentPlayerBlobUrl); } catch (e) {}
        currentPlayerBlobUrl = null;
      }

      const blob = await hit.blob();
      currentPlayerBlobUrl = URL.createObjectURL(blob);
      currentPlayerKey = key;

      const player = document.getElementById('vb-offline-player');
      const vid = document.getElementById('vb-offline-video-el');
      const muteBtn = document.getElementById('vb-op-mute-btn');
      if (vid) {
        vid.muted = false;
        if (muteBtn) muteBtn.innerHTML = SVG_SOUND_ON;
        vid.src = currentPlayerBlobUrl;
        vid.play().catch(() => {});
      }
      const cr = document.getElementById('vb-op-creator');
      const cp = document.getElementById('vb-op-caption');
      const sz = document.getElementById('vb-op-size');
      if (cr) cr.textContent = rec.creatorName || 'Creator';
      if (cp) cp.textContent = rec.caption || '';
      if (sz) sz.textContent = `${rec.mediaType === 'reel' ? 'Reel' : 'Video'} • ${fmtMB(rec.size)} • Playing offline`;

      player?.classList.add('show');
      if (typeof window.vbSyncNativeLayerLock === 'function') window.vbSyncNativeLayerLock();
      syncSideButtonVisibility();
    },

    closePlayer() {
      const vid = document.getElementById('vb-offline-video-el');
      if (vid) {
        try { vid.pause(); } catch (e) {}
        vid.removeAttribute('src');
        vid.load();
      }
      if (currentPlayerBlobUrl) {
        try { URL.revokeObjectURL(currentPlayerBlobUrl); } catch (e) {}
        currentPlayerBlobUrl = null;
      }
      currentPlayerKey = null;
      document.getElementById('vb-offline-player')?.classList.remove('show');
      if (typeof window.vbSyncNativeLayerLock === 'function') window.vbSyncNativeLayerLock();
      syncSideButtonVisibility();
    },

    togglePlayerMute() {
      const vid = document.getElementById('vb-offline-video-el');
      if (!vid) return;
      vid.muted = !vid.muted;
      const muteBtn = document.getElementById('vb-op-mute-btn');
      if (muteBtn) muteBtn.innerHTML = vid.muted ? SVG_SOUND_OFF : SVG_SOUND_ON;
      if (window.showToast) window.showToast(vid.muted ? '🔇 Muted' : '🔊 Sound ON');
    },

    playNext() {
      const keys = Array.from(offlineMetaMap.keys());
      if (keys.length <= 1) return;
      const idx = keys.indexOf(currentPlayerKey);
      window.vbOffline.playOfflineVideo(keys[(idx + 1) % keys.length]);
    },

    playPrev() {
      const keys = Array.from(offlineMetaMap.keys());
      if (keys.length <= 1) return;
      const idx = keys.indexOf(currentPlayerKey);
      window.vbOffline.playOfflineVideo(keys[(idx - 1 + keys.length) % keys.length]);
    },

    async deleteCurrentPlaying() {
      if (!currentPlayerKey) return;
      const delKey = currentPlayerKey;
      window.vbOffline.closePlayer();
      await window.vbOffline.removeVideo(delKey);
    }
  };

  // Fallback: if user taps a deferred feed video directly before IntersectionObserver fires
  document.addEventListener('click', (e) => {
    const vid = e.target?.closest?.('video[data-stream-src]:not([src])');
    if (vid && window.vbVideoCache) {
      window.vbVideoCache.attachAndPlay(vid, vid.dataset.streamSrc, {
        mediaKey: vid.dataset.vbMediaKey || '',
        autoCacheDelayMs: 900
      });
    }
  }, true);

  // Hook vbHasBlockingOverlay & vbSyncNativeLayerLock to include Offline Drawer/Player & side tab
  if (typeof window.vbHasBlockingOverlay === 'function') {
    const _origBlocking = window.vbHasBlockingOverlay;
    window.vbHasBlockingOverlay = () => {
      const offDrawer = !!document.getElementById('vb-offline-drawer')?.classList.contains('show');
      const offPlayer = !!document.getElementById('vb-offline-player')?.classList.contains('show');
      return _origBlocking() || offDrawer || offPlayer;
    };
  }

  if (typeof window.vbSyncNativeLayerLock === 'function') {
    const _origSync = window.vbSyncNativeLayerLock;
    window.vbSyncNativeLayerLock = () => {
      _origSync();
      const offDrawer = !!document.getElementById('vb-offline-drawer')?.classList.contains('show');
      const offPlayer = !!document.getElementById('vb-offline-player')?.classList.contains('show');
      if (offDrawer || offPlayer) {
        document.querySelectorAll('.page').forEach(p => p.classList.add('vb-scroll-locked'));
      }
      syncSideButtonVisibility();
    };
  }

  // Hook openPostViewer so video posts play from cache & show an Offline save button
  if (typeof window.openPostViewer === 'function') {
    const _origOpenPv = window.openPostViewer;
    window.openPostViewer = (postId) => {
      _origOpenPv(postId);
      const post = (window.allPosts || []).find(p => p.id === postId);
      if (!post || !/\.(mp4|webm|mov|m4v|3gp|mkv)(\?|$)|\/video\/upload\/|workers\.dev\/v\//i.test(post.mediaUrl || '')) return;
      const owner = (window.allUsers || []).find(u => (u.uid || u.id) === post.uid) || {};
      window.vbOffline.registerMedia('post', post.id, {
        mediaUrl: post.mediaUrl,
        caption: post.caption || '',
        creatorName: owner.name || 'Creator',
        creatorAvatar: owner.avatar || ''
      });
      const pvVid = document.querySelector('#pv-media video');
      if (pvVid && window.vbVideoCache) {
        window.vbVideoCache.attachAndPlay(pvVid, post.mediaUrl, { mediaKey: `post:${post.id}`, autoCacheDelayMs: 900 });
      }
      const pvActions = document.getElementById('pv-actions');
      if (pvActions && !pvActions.querySelector('.vb-pv-offline-btn')) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'vb-pv-offline-btn';
        btn.setAttribute('data-vb-ol-btn', `post:${post.id}`);
        btn.innerHTML = '<i class="fa-solid fa-cloud-arrow-down"></i><span>Offline</span>';
        btn.onclick = (e) => {
          e.stopPropagation();
          window.vbOffline.handleButtonClick('post', post.id);
        };
        pvActions.appendChild(btn);
        updateButtonsForKey(`post:${post.id}`);
      }
    };
  }

  window.addEventListener('online', syncOfflineNetStatusPill);
  window.addEventListener('offline', () => {
    syncOfflineNetStatusPill();
    updateOfflineBadges();
  });

  loadOfflineMetadata();
  // Side button hidden in V3+; periodic 600ms polling removed for 60FPS playback
})();


// =========================================================================
// VIBELY V3 MASTER UPDATE MODULE
// Covers All 10 Updates:
// 1. Instant Milestone Claims (5-day Story Streak claim lock removed)
// 2. 15-Day Consecutive Story Streak Required for Withdrawals
// 3. 10% Withdrawal Charge + Platform Transparency & Server Maintenance Notice
// 4. Full English App UI
// 5. Reels Top Bar (For You | Following | Offline) & Awkward Side Button Removed
// 6. Distinct Sponsored Advertisement Cards on Home Page
// 7. Text-Only Kinetic Splash Animation (Paired with index.html & style.css)
// 8. Simplified UPI KYC Form (Full Name, UPI ID, Amount Only)
// 9. Profile Level-Up System (Levels 1-5, 100 pts/level, Progressive Difficulty)
// 10. Level Withdrawal Limits, Active Unpaid Lock & Real-Time Live Tracking
// =========================================================================
(function initVibelyV3MasterUpdates() {
  const WITHDRAW_REQUIRED_STREAK = 15;
  const WITHDRAW_FEE_PERCENT = 10;
  const EXPIRE_MS = 24 * 60 * 60 * 1000;

  // Progressive Level-Up System (100 Points per Level)
  // Level 1: Easy (1.0 XP/pt -> 100 XP)
  // Level 2: Normal (2.5 XP/pt -> 250 XP)
  // Level 3: Hard (6.0 XP/pt -> 600 XP)
  // Level 4: Very Hard (14.0 XP/pt -> 1,400 XP)
  // Level 5: Hardest (30.0 XP/pt -> 3,000 XP Mastery)
  const LEVEL_TIERS = [
    { level: 1, name: 'Starter', difficulty: 'Easy',      xpPerPoint: 1.0,  xpSpan: 100,  startXp: 0,    minWithdraw: 5,   maxWithdraw: 100,      limitLabel: 'Up to ₹100',   icon: 'fa-seedling', bg: 'linear-gradient(135deg,#9a5b1a,#cd7f32)' },
    { level: 2, name: 'Rising',  difficulty: 'Normal',    xpPerPoint: 2.5,  xpSpan: 250,  startXp: 100,  minWithdraw: 100, maxWithdraw: 200,      limitLabel: '₹100 – ₹200',  icon: 'fa-bolt',     bg: 'linear-gradient(135deg,#475569,#94a3b8)' },
    { level: 3, name: 'Creator', difficulty: 'Hard',      xpPerPoint: 6.0,  xpSpan: 600,  startXp: 350,  minWithdraw: 200, maxWithdraw: 500,      limitLabel: '₹200 – ₹500',  icon: 'fa-star',     bg: 'linear-gradient(135deg,#996515,#d4af37)' },
    { level: 4, name: 'Pro',     difficulty: 'Very Hard', xpPerPoint: 14.0, xpSpan: 1400, startXp: 950,  minWithdraw: 500, maxWithdraw: 1000,     limitLabel: '₹500 – ₹1,000', icon: 'fa-gem',     bg: 'linear-gradient(135deg,#047857,#10b981)' },
    { level: 5, name: 'Legend',  difficulty: 'Hardest',   xpPerPoint: 30.0, xpSpan: 3000, startXp: 2350, minWithdraw: 5,   maxWithdraw: Infinity, limitLabel: 'Unlimited',    icon: 'fa-crown',    bg: 'linear-gradient(135deg,#5b21b6,#9333ea)' }
  ];

  const CREATOR_MILESTONES_V3 = [
    { id: 'reel_1',   category: 'reel',  target: 1,   rupees: 2,   coins: 200,   icon: 'fa-clapperboard', title: 'Upload 1 Reel',          labelEn: '1 Reel Uploaded' },
    { id: 'reel_10',  category: 'reel',  target: 10,  rupees: 30,  coins: 3000,  icon: 'fa-clapperboard', title: 'Upload 10 Reels',        labelEn: '10 Reels Uploaded' },
    { id: 'reel_50',  category: 'reel',  target: 50,  rupees: 60,  coins: 6000,  icon: 'fa-clapperboard', title: 'Upload 50 Reels',        labelEn: '50 Reels Uploaded' },
    { id: 'reel_100', category: 'reel',  target: 100, rupees: 150, coins: 15000, icon: 'fa-clapperboard', title: 'Upload 100 Reels',       labelEn: '100 Reels Uploaded' },
    { id: 'story_5',  category: 'story', target: 5,   rupees: 5,   coins: 500,   icon: 'fa-fire',         title: '5-Day Story Streak',     labelEn: '5-Day Story Streak' },
    { id: 'story_10', category: 'story', target: 10,  rupees: 20,  coins: 2000,  icon: 'fa-fire',         title: '10-Day Story Streak',    labelEn: '10-Day Story Streak' },
    { id: 'story_30', category: 'story', target: 30,  rupees: 50,  coins: 5000,  icon: 'fa-fire',         title: '30-Day Story Streak',    labelEn: '30-Day Story Streak' },
    { id: 'post_10',  category: 'post',  target: 10,  rupees: 20,  coins: 2000,  icon: 'fa-image',        title: 'Upload 10 Posts',        labelEn: '10 Posts Uploaded' },
    { id: 'post_50',  category: 'post',  target: 50,  rupees: 50,  coins: 5000,  icon: 'fa-image',        title: 'Upload 50 Posts',        labelEn: '50 Posts Uploaded' },
    { id: 'post_100', category: 'post',  target: 100, rupees: 100, coins: 10000, icon: 'fa-image',        title: 'Upload 100 Posts',       labelEn: '100 Posts Uploaded' }
  ];

  const CATEGORY_META_EN = {
    reel:  { label: '🎬 Reels Missions', unit: 'reels' },
    story: { label: '🔥 Story Streak Missions', unit: 'days' },
    post:  { label: '📸 Post Missions', unit: 'posts' }
  };

  const esc = (s) => String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* =========================================================
     UPDATE 6: UNMISTAKABLE SPONSORED AD CARDS ON HOME PAGE
     ========================================================= */
  function extractHost(url) {
    try { return new URL(url).hostname.replace(/^www\./, ''); }
    catch (e) { return 'Sponsored Link'; }
  }

  function vbBuildDistinctAdCardHTML(ad) {
    const host = extractHost(ad.targetUrl || '');
    return `
      <article class="vb-ad-card" aria-label="Advertisement">
        <div class="vb-ad-top-banner">
          <div class="vb-ad-top-left">
            <span class="vb-ad-tag-box">AD</span>
            <i class="fa-solid fa-bullhorn"></i>
            <span>Sponsored Advertisement</span>
          </div>
          <span class="vb-ad-domain-pill">${esc(host)}</span>
        </div>
        <div class="vb-ad-media-wrap">
          <span class="vb-ad-sponsored-pill">Promoted Ad</span>
          <img src="${esc(ad.imageUrl)}" alt="Sponsored Advertisement" loading="lazy">
        </div>
        <div class="vb-ad-meta">
          <div class="vb-ad-meta-row">
            <div class="vb-ad-text-col">
              <div class="vb-ad-title">${esc(ad.title || 'Sponsored Offer')}</div>
              <div class="vb-ad-disclaimer"><i class="fa-solid fa-up-right-from-square"></i> External sponsored promotion</div>
            </div>
            <a class="vb-ad-cta" href="${esc(ad.targetUrl)}" target="_blank" rel="noopener noreferrer">${esc(ad.buttonText || 'Learn More')} <i class="fa-solid fa-arrow-up-right-from-square" style="margin-left:6px;"></i></a>
          </div>
        </div>
      </article>`;
  }

  window.vbFillAllAdSlots = () => {
    const ads = Array.isArray(window.vbAllAds) ? window.vbAllAds : [];
    const topHost = document.getElementById('vibely-home-ads');
    const infeedSlots = document.querySelectorAll('#home-feed .vb-infeed-ad-slot');
    if (!ads.length) {
      if (topHost) topHost.innerHTML = '';
      infeedSlots.forEach(s => { s.innerHTML = ''; });
      return;
    }
    const shuffle = (arr) => {
      const a = [...arr];
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    };
    let deck = shuffle(ads), idx = 0, lastId = null;
    const pick = () => {
      if (idx >= deck.length) {
        deck = shuffle(ads);
        if (deck.length > 1 && deck[0].id === lastId) [deck[0], deck[1]] = [deck[1], deck[0]];
        idx = 0;
      }
      const item = deck[idx++];
      lastId = item.id;
      return item;
    };
    if (topHost) topHost.innerHTML = vbBuildDistinctAdCardHTML(pick());
    infeedSlots.forEach(slot => { slot.innerHTML = vbBuildDistinctAdCardHTML(pick()); });
  };

  /* =========================================================
     UPDATE 5: REELS TOP BAR — FOR YOU | FOLLOWING | OFFLINE
     ========================================================= */
  window.vbReelsActiveTab = 'foryou';

  window.vbSwitchReelsTab = (tab) => {
    window.vbReelsActiveTab = (tab === 'following') ? 'following' : 'foryou';
    document.getElementById('reels-tab-foryou')?.classList.toggle('active', window.vbReelsActiveTab === 'foryou');
    document.getElementById('reels-tab-following')?.classList.toggle('active', window.vbReelsActiveTab === 'following');
    window.loadReels(null);
  };

  window.vbOpenOfflineFromReels = () => {
    if (typeof window.vbStopAllMedia === 'function') window.vbStopAllMedia(null);
    if (window.vbOffline && typeof window.vbOffline.openDrawer === 'function') {
      window.vbOffline.openDrawer();
    } else {
      window.showToast('Offline library is loading...');
    }
  };

  const _origLoadReelsV3 = window.loadReels;
  window.loadReels = async (targetReelId = null) => {
    if (targetReelId) {
      window.vbReelsActiveTab = 'foryou';
      document.getElementById('reels-tab-foryou')?.classList.add('active');
      document.getElementById('reels-tab-following')?.classList.remove('active');
    }
    if (window.vbReelsActiveTab === 'following') {
      const container = document.getElementById('reels-feed-container');
      const me = (window.allUsers || []).find(u => (u.uid || u.id) === auth.currentUser?.uid);
      const followingIds = Array.isArray(me?.following) ? me.following : [];
      if (!window.allReelsGlobal || window.allReelsGlobal.length === 0) {
        const snap = await getDocs(query(collection(db, 'reels'), orderBy('timestamp', 'desc'), limit(REEL_PAGE_SIZE)));
        window.allReelsGlobal = [];
        snap.forEach(d => window.allReelsGlobal.push({ id: d.id, ...d.data() }));
      }
      const followedReels = (window.allReelsGlobal || []).filter(r => followingIds.includes(r.uid));
      if (!followedReels.length && container) {
        if (typeof window.vbStopAllMedia === 'function') window.vbStopAllMedia(null);
        container.innerHTML = `
          <div class="vb-reels-empty-state">
            <i class="fa-solid fa-user-group"></i>
            <h3>No Following Reels Yet</h3>
            <p>Follow creators to see their latest Reels right here in your Following feed.</p>
            <button type="button" onclick="window.vbSwitchReelsTab('foryou')">Explore For You Reels</button>
          </div>`;
        return;
      }
      const backup = window.allReelsGlobal;
      window.allReelsGlobal = followedReels;
      try { await _origLoadReelsV3(targetReelId); }
      finally { window.allReelsGlobal = backup; }
      return;
    }
    await _origLoadReelsV3(targetReelId);
  };

  /* =========================================================
     UPDATE 9: PROFILE LEVEL-UP SYSTEM (LEVELS 1-5, 100 PTS/LVL)
     ========================================================= */
  let myLastKnownLevel = null;

  function computeLevelFromXp(rawXp) {
    const xp = Math.max(0, Math.floor(Number(rawXp || 0)));
    let tier = LEVEL_TIERS[0];
    for (let i = LEVEL_TIERS.length - 1; i >= 0; i--) {
      if (xp >= LEVEL_TIERS[i].startXp) { tier = LEVEL_TIERS[i]; break; }
    }
    const xpIntoLevel = Math.max(0, xp - tier.startXp);
    const points = Math.min(100, Math.floor(xpIntoLevel / tier.xpPerPoint));
    const isMaxMastery = tier.level === 5 && points >= 100;
    const nextTier = LEVEL_TIERS.find(t => t.level === tier.level + 1) || null;
    const xpNeededForNext = nextTier ? Math.max(0, nextTier.startXp - xp) : Math.max(0, (tier.startXp + tier.xpSpan) - xp);
    return {
      ...tier,
      totalXp: xp,
      points,
      pointsOutOf: 100,
      isMaxMastery,
      nextTier,
      xpNeededForNext
    };
  }

  function computeBaselineContentXp(uid, userDoc) {
    const posts = (window.allPosts || []).filter(p => p.uid === uid);
    const reels = (window.allReelsGlobal || []).filter(r => r.uid === uid);
    const postCount = Math.max(posts.length, Number(userDoc?.postCount || 0));
    const reelCount = reels.length;
    let likesReceived = 0, commentsReceived = 0;
    posts.forEach(p => {
      likesReceived += Array.isArray(p.likes) ? p.likes.length : 0;
      commentsReceived += Array.isArray(p.comments) ? p.comments.length : 0;
    });
    reels.forEach(r => {
      likesReceived += Array.isArray(r.likes) ? r.likes.length : 0;
      commentsReceived += Array.isArray(r.comments) ? r.comments.length : 0;
    });
    const followersCount = Array.isArray(userDoc?.followers) ? userDoc.followers.length : 0;
    const storyDaysCount = Array.isArray(userDoc?.creatorMilestones?.storyDates) ? userDoc.creatorMilestones.storyDates.length : 0;
    return (postCount * 15) + (reelCount * 20) + (storyDaysCount * 10) + (likesReceived * 3) + (commentsReceived * 5) + (followersCount * 4);
  }

  window.vbGetUserLevelInfo = (uid, userDocOverride = null) => {
    const targetUid = uid || auth.currentUser?.uid;
    const uDoc = userDocOverride || (window.allUsers || []).find(u => (u.uid || u.id) === targetUid) || {};
    const baselineXp = computeBaselineContentXp(targetUid, uDoc);
    const activityXp = Math.max(0, Number(uDoc?.levelProfile?.activityXp || 0));
    const storedPeakXp = Math.max(0, Number(uDoc?.levelProfile?.totalXp || 0));
    const totalXp = Math.max(storedPeakXp, baselineXp + activityXp);
    return computeLevelFromXp(totalXp);
  };

  window.vbAwardActivityXp = async (deltaXp, actionName = 'Activity') => {
    const user = auth.currentUser;
    if (!user || !deltaXp || deltaXp <= 0) return;
    const uObj = (window.allUsers || []).find(u => (u.uid || u.id) === user.uid);
    const prevInfo = window.vbGetUserLevelInfo(user.uid, uObj);
    const prevActivity = Number(uObj?.levelProfile?.activityXp || 0);
    const nextActivity = prevActivity + deltaXp;
    const baseline = computeBaselineContentXp(user.uid, uObj);
    const nextTotalXp = Math.max(prevInfo.totalXp + deltaXp, baseline + nextActivity);
    const nextInfo = computeLevelFromXp(nextTotalXp);

    const levelProfile = {
      level: nextInfo.level,
      points: nextInfo.points,
      activityXp: nextActivity,
      totalXp: nextTotalXp,
      updatedAt: Date.now()
    };
    if (uObj) uObj.levelProfile = levelProfile;

    if (myLastKnownLevel !== null && nextInfo.level > myLastKnownLevel) {
      window.showToast(`🎉 Level Up! You reached Level ${nextInfo.level} (${nextInfo.name}) — Withdraw Limit: ${nextInfo.limitLabel}!`);
    }
    myLastKnownLevel = nextInfo.level;

    try {
      await setDoc(doc(db, 'users', user.uid), { levelProfile }, { merge: true });
    } catch (e) {}
    window.vbRenderProfileLevelUI();
    window.vbRefreshWalletEligibilityUI();
  };

  window.vbRenderProfileLevelUI = () => {
    const viewedUid = window.currentProfileViewUid || window.globalProfileUid || auth.currentUser?.uid;
    if (!viewedUid) return;
    const info = window.vbGetUserLevelInfo(viewedUid);
    const sig = `${viewedUid}:${info.level}:${info.points}:${info.totalXp}`;

    // 1. Level Badge next to #profile-name
    const nameEl = document.getElementById('profile-name');
    if (nameEl) {
      let pill = nameEl.querySelector('.vb-level-pill');
      if (!pill || pill.dataset.lvlSig !== sig) {
        if (!pill) {
          pill = document.createElement('span');
          nameEl.appendChild(pill);
        }
        pill.dataset.lvlSig = sig;
        pill.className = `vb-level-pill lvl-${info.level}`;
        pill.innerHTML = `<i class="fa-solid ${info.icon}"></i> LVL ${info.level}`;
        pill.title = `Level ${info.level} ${info.name} (${info.points}/100 Points)`;
      }
    }

    // 2. Detailed Level Progress Card on Profile
    const card = document.getElementById('vb-profile-level-card');
    if (card && card.dataset.lvlSig !== sig) {
      card.dataset.lvlSig = sig;
      const nextText = info.nextTier
        ? `${100 - info.points} pts to Level ${info.nextTier.level} (${info.nextTier.name})`
        : (info.isMaxMastery ? 'Max Level Mastery Achieved!' : `${100 - info.points} pts to Legend Mastery`);
      card.innerHTML = `
        <div class="vb-lvl-top">
          <div class="vb-lvl-emblem" style="background:${info.bg};">
            <i class="fa-solid ${info.icon}"></i>
            <span>LVL ${info.level}</span>
          </div>
          <div class="vb-lvl-head-info">
            <div class="vb-lvl-title-row">
              <span class="vb-lvl-name">Level ${info.level} • ${info.name}</span>
              <span class="vb-lvl-diff-tag">${info.difficulty}</span>
            </div>
            <div class="vb-lvl-limit-line"><i class="fa-solid fa-wallet" style="color:#c59b27;margin-right:4px;"></i> Withdraw Limit: <b>${info.limitLabel}</b></div>
          </div>
          <div class="vb-lvl-pts-box">
            <div class="vb-lvl-pts-num">${info.points} / 100</div>
            <div class="vb-lvl-pts-lbl">Points</div>
          </div>
        </div>
        <div class="vb-lvl-bar">
          <div class="vb-lvl-fill" style="width:${info.points}%;background:${info.bg};"></div>
        </div>
        <div class="vb-lvl-foot">
          <span><i class="fa-solid fa-chart-simple" style="color:#c59b27;"></i> ${nextText}</span>
          <span>Earn via Posts, Reels, Stories, Likes &amp; Comments</span>
        </div>`;
    }
  };

  // Hook engagement actions to award Activity XP
  if (typeof window.togglePostLike === 'function' && !window._vbV3XpPostLike) {
    window._vbV3XpPostLike = true;
    const orig = window.togglePostLike;
    window.togglePostLike = async (postId, ownerUid, isCurrentlyLiked) => {
      await orig(postId, ownerUid, isCurrentlyLiked);
      if (!isCurrentlyLiked) window.vbAwardActivityXp(2, 'Post Like');
    };
  }
  if (typeof window.toggleReelLike === 'function' && !window._vbV3XpReelLike) {
    window._vbV3XpReelLike = true;
    const orig = window.toggleReelLike;
    window.toggleReelLike = (reelId, btn) => {
      const wasLiked = btn?.querySelector('i')?.classList.contains('fa-solid');
      orig(reelId, btn);
      if (!wasLiked) window.vbAwardActivityXp(2, 'Reel Like');
    };
  }
  if (typeof window.vbSubmitPostComment === 'function' && !window._vbV3XpPostCmt) {
    window._vbV3XpPostCmt = true;
    const orig = window.vbSubmitPostComment;
    window.vbSubmitPostComment = async () => {
      const hasTxt = !!document.getElementById('new-comment-text')?.value?.trim();
      await orig();
      if (hasTxt) window.vbAwardActivityXp(4, 'Post Comment');
    };
  }
  if (typeof window.vbSubmitReelComment === 'function' && !window._vbV3XpReelCmt) {
    window._vbV3XpReelCmt = true;
    const orig = window.vbSubmitReelComment;
    window.vbSubmitReelComment = async () => {
      const hasTxt = !!document.getElementById('new-reel-comment-text')?.value?.trim();
      await orig();
      if (hasTxt) window.vbAwardActivityXp(4, 'Reel Comment');
    };
    window.postReelComment = window.vbSubmitReelComment;
  }
  if (typeof window.addGolpoCoins === 'function' && !window._vbV3XpCoins) {
    window._vbV3XpCoins = true;
    const orig = window.addGolpoCoins;
    window.addGolpoCoins = async (amount, reason, bypass, meta) => {
      const ok = await orig(amount, reason, bypass, meta);
      if (ok && (reason === 'Activity Reward' || reason === 'Daily Login')) {
        window.vbAwardActivityXp(5, reason);
      }
      return ok;
    };
  }

  /* =========================================================
     UPDATE 1: CREATOR MILESTONES WITHOUT 5-DAY STREAK LOCK (ENGLISH)
     ========================================================= */
  let cmStateV3 = null;
  let cmFilterV3 = 'all';
  let cmTickerV3 = null;
  const cmClaimingV3 = new Set();

  function dateKeyOffset(daysOffset = 0, baseMs = Date.now()) {
    const b = new Date(baseMs);
    const d = new Date(b.getFullYear(), b.getMonth(), b.getDate() + daysOffset);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function calcStreak(datesArr, nowMs = Date.now()) {
    const uniq = new Set((datesArr || []).filter(Boolean));
    if (!uniq.size) return 0;
    let cursor = uniq.has(dateKeyOffset(0, nowMs)) ? 0 : (uniq.has(dateKeyOffset(-1, nowMs)) ? -1 : null);
    if (cursor === null) return 0;
    let streak = 0;
    while (uniq.has(dateKeyOffset(cursor, nowMs)) && streak < 400) { streak++; cursor--; }
    return streak;
  }

  function defaultCmState() {
    const milestones = {};
    CREATOR_MILESTONES_V3.forEach(d => {
      milestones[d.id] = { status: 'locked', completedAt: null, expiresAt: null, claimedAt: null, expiredAt: null };
    });
    return { initialized: true, totalPosts: 0, totalReels: 0, storyDates: [], storyStreak: 0, maxStoryStreak: 0, lastStoryDate: '', milestones, updatedAt: Date.now() };
  }

  function normalizeCm(raw) {
    const base = defaultCmState();
    if (!raw || typeof raw !== 'object') return base;
    base.initialized = raw.initialized === true;
    base.totalPosts = Math.max(0, Number(raw.totalPosts || 0));
    base.totalReels = Math.max(0, Number(raw.totalReels || 0));
    base.storyDates = Array.isArray(raw.storyDates)
      ? Array.from(new Set(raw.storyDates.filter(d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)))).sort()
      : [];
    base.maxStoryStreak = Math.max(0, Number(raw.maxStoryStreak || 0));
    base.lastStoryDate = typeof raw.lastStoryDate === 'string' ? raw.lastStoryDate : (base.storyDates[base.storyDates.length - 1] || '');
    const rawMap = (raw.milestones && typeof raw.milestones === 'object') ? raw.milestones : {};
    CREATOR_MILESTONES_V3.forEach(def => {
      const m = rawMap[def.id];
      if (m && typeof m === 'object') {
        base.milestones[def.id] = {
          status: ['locked', 'claimable', 'claimed', 'expired'].includes(m.status) ? m.status : 'locked',
          completedAt: m.completedAt ? Number(m.completedAt) : null,
          expiresAt: m.expiresAt ? Number(m.expiresAt) : null,
          claimedAt: m.claimedAt ? Number(m.claimedAt) : null,
          expiredAt: m.expiredAt ? Number(m.expiredAt) : null
        };
      }
    });
    base.storyStreak = calcStreak(base.storyDates);
    if (base.storyStreak > base.maxStoryStreak) base.maxStoryStreak = base.storyStreak;
    return base;
  }

  function getProgressV3(state, def, activeStreak) {
    if (def.category === 'reel') return Number(state.totalReels || 0);
    if (def.category === 'post') return Number(state.totalPosts || 0);
    return Number(activeStreak || 0);
  }

  function evalMilestonesV3(state, nowMs = Date.now()) {
    const activeStreak = calcStreak(state.storyDates, nowMs);
    let changed = false;
    if (state.storyStreak !== activeStreak) { state.storyStreak = activeStreak; changed = true; }
    if (activeStreak > state.maxStoryStreak) { state.maxStoryStreak = activeStreak; changed = true; }
    const newlyCompleted = [];
    CREATOR_MILESTONES_V3.forEach(def => {
      const m = state.milestones[def.id] || { status: 'locked', completedAt: null, expiresAt: null, claimedAt: null, expiredAt: null };
      state.milestones[def.id] = m;
      if (m.status === 'claimed' || m.status === 'expired') return;
      if (m.status === 'claimable') {
        if (m.expiresAt && nowMs >= m.expiresAt) { m.status = 'expired'; m.expiredAt = nowMs; changed = true; }
        return;
      }
      if (getProgressV3(state, def, activeStreak) >= def.target) {
        m.status = 'claimable';
        m.completedAt = nowMs;
        m.expiresAt = nowMs + EXPIRE_MS;
        changed = true;
        newlyCompleted.push(def);
      }
    });
    if (changed) state.updatedAt = nowMs;
    return { changed, activeStreak, newlyCompleted };
  }

  function fmtRem(ms) {
    const r = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(r / 3600), m = Math.floor((r % 3600) / 60), s = r % 60;
    return `${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
  }

  window.vbUpdateTopMissionDot = () => {
    const dot = document.getElementById('vb-mission-dot');
    if (!dot) return;
    const ready = !!(window._vbWeeklyMissionReady || window._vbCreatorMilestoneReady);
    dot.classList.toggle('show', ready);
  };

  window.vbGetCurrentStoryStreak = () => {
    if (cmStateV3) return calcStreak(cmStateV3.storyDates, Date.now());
    const u = (window.allUsers || []).find(x => (x.uid || x.id) === auth.currentUser?.uid);
    return calcStreak(u?.creatorMilestones?.storyDates || [], Date.now());
  };

  function renderMilestonesV3() {
    const listEl = document.getElementById('vb-cm-list');
    if (!listEl) return;
    if (!cmStateV3) { listEl.innerHTML = '<div class="spinner" style="margin:18px auto;"></div>'; return; }
    const nowMs = Date.now();
    const activeStreak = calcStreak(cmStateV3.storyDates, nowMs);

    const anyReady = CREATOR_MILESTONES_V3.some(def => {
      const m = cmStateV3.milestones[def.id];
      return m && m.status === 'claimable' && (!m.expiresAt || nowMs < m.expiresAt);
    });
    window._vbCreatorMilestoneReady = anyReady;
    window.vbUpdateTopMissionDot();
    window.vbRefreshWalletEligibilityUI();

    const cats = cmFilterV3 === 'all' ? ['reel', 'story', 'post'] : [cmFilterV3];
    let htmlOut = '';
    cats.forEach(cat => {
      const meta = CATEGORY_META_EN[cat];
      const defs = CREATOR_MILESTONES_V3.filter(x => x.category === cat);
      const claimedCount = defs.filter(d => cmStateV3.milestones[d.id]?.status === 'claimed').length;
      htmlOut += `<div class="vb-cm-section-label"><span>${meta.label}</span><span>${claimedCount}/${defs.length} Claimed</span></div>`;

      defs.forEach(def => {
        const m = cmStateV3.milestones[def.id] || { status: 'locked' };
        const curRaw = getProgressV3(cmStateV3, def, activeStreak);
        const curDisp = Math.min(curRaw, def.target);
        const pct = Math.min(100, Math.round((curDisp / def.target) * 100));
        const remMs = (m.expiresAt || 0) - nowMs;

        let cardCls = 'vb-cm-item', footLeft = '', actionBtn = '';
        if (m.status === 'claimed') {
          cardCls += ' is-claimed';
          const dt = m.claimedAt ? new Date(m.claimedAt).toLocaleDateString('en-US') : '';
          footLeft = `<span class="vb-cm-countdown" style="color:#059669;"><i class="fa-solid fa-circle-check"></i> Claimed once${dt ? ' • ' + dt : ''}</span>`;
          actionBtn = `<button type="button" class="vb-cm-claim-btn claimed" disabled><i class="fa-solid fa-check"></i> Claimed</button>`;
        } else if (m.status === 'expired' || (m.status === 'claimable' && remMs <= 0)) {
          cardCls += ' is-expired';
          footLeft = `<span class="vb-cm-countdown" style="color:#64748b;"><i class="fa-solid fa-hourglass-end"></i> 24h expired • No longer available</span>`;
          actionBtn = `<button type="button" class="vb-cm-claim-btn expired" disabled><i class="fa-solid fa-ban"></i> Expired</button>`;
        } else if (m.status === 'claimable') {
          cardCls += ' is-ready';
          const isUrgent = remMs < 3 * 3600 * 1000;
          const busy = cmClaimingV3.has(def.id);
          footLeft = `<span class="vb-cm-countdown ${isUrgent ? 'urgent' : ''}" data-exp-ms="${m.expiresAt}"><i class="fa-solid fa-clock"></i> <span class="vb-cm-timer-txt">${fmtRem(remMs)}</span> left</span>`;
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
            <div class="vb-cm-bar"><div class="vb-cm-fill" style="width:${m.status !== 'locked' ? 100 : pct}%"></div></div>
            <div class="vb-cm-foot">${footLeft}${actionBtn}</div>
          </div>`;
      });
    });
    listEl.innerHTML = htmlOut;
  }

  window.vbSetMilestoneFilter = (f, btn) => {
    cmFilterV3 = f || 'all';
    document.querySelectorAll('.vb-cm-filter-btn').forEach(b => b.classList.toggle('active', b === btn));
    renderMilestonesV3();
  };

  window.vbStartMilestoneTicker = () => {
    if (cmTickerV3) clearInterval(cmTickerV3);
    cmTickerV3 = setInterval(() => {
      if (document.hidden || !cmStateV3) return;
      if (!document.getElementById('ultra-wallet-page')?.classList.contains('show')) return;
      const nowMs = Date.now();
      let expiredNow = false;
      CREATOR_MILESTONES_V3.forEach(def => {
        const m = cmStateV3.milestones[def.id];
        if (m && m.status === 'claimable' && m.expiresAt && nowMs >= m.expiresAt) {
          m.status = 'expired'; m.expiredAt = nowMs; expiredNow = true;
        }
      });
      if (expiredNow) {
        if (auth.currentUser) setDoc(doc(db, 'users', auth.currentUser.uid), { creatorMilestones: cmStateV3 }, { merge: true }).catch(() => {});
        renderMilestonesV3();
        return;
      }
      document.querySelectorAll('#vb-cm-list .vb-cm-countdown[data-exp-ms]').forEach(el => {
        const rem = Number(el.getAttribute('data-exp-ms') || 0) - nowMs;
        const sp = el.querySelector('.vb-cm-timer-txt');
        if (sp) sp.textContent = fmtRem(rem);
        el.classList.toggle('urgent', rem < 3 * 3600 * 1000);
      });
    }, 1000);
  };
  window.vbStopMilestoneTicker = () => { if (cmTickerV3) { clearInterval(cmTickerV3); cmTickerV3 = null; } };

  window.vbLoadCreatorMilestones = async () => {
    const user = auth.currentUser;
    if (!user) return;
    try {
      const uData = (await window.vbGetOwnUserData(user.uid)) || {};
      const state = normalizeCm(uData.creatorMilestones);
      if (!state.initialized) {
        const [pRes, rRes, sRes] = await Promise.allSettled([
          getDocs(query(collection(db, 'posts'), where('uid', '==', user.uid))),
          getDocs(query(collection(db, 'reels'), where('uid', '==', user.uid))),
          getDocs(query(collection(db, 'stories'), where('uid', '==', user.uid)))
        ]);
        state.totalPosts = Math.max(state.totalPosts, pRes.status === 'fulfilled' ? pRes.value.size : Number(uData.postCount || 0));
        state.totalReels = Math.max(state.totalReels, rRes.status === 'fulfilled' ? rRes.value.size : 0);
        const dateSet = new Set(state.storyDates || []);
        (uData.weeklyMission?.storyDays || []).forEach(d => { if (/^\d{4}-\d{2}-\d{2}$/.test(d)) dateSet.add(d); });
        if (sRes.status === 'fulfilled') {
          sRes.value.forEach(sd => {
            const ts = sd.data()?.timestamp;
            const ms = ts?.toMillis ? ts.toMillis() : (typeof ts === 'number' ? ts : 0);
            if (ms > 0) dateSet.add(dateKeyOffset(0, ms));
          });
        }
        state.storyDates = Array.from(dateSet).sort();
        state.lastStoryDate = state.storyDates[state.storyDates.length - 1] || '';
        state.initialized = true;
      }
      const ev = evalMilestonesV3(state, Date.now());
      cmStateV3 = state;
      if (!uData.creatorMilestones?.initialized || ev.changed) {
        await setDoc(doc(db, 'users', user.uid), { creatorMilestones: state }, { merge: true }).catch(() => {});
      }
      renderMilestonesV3();
    } catch (e) {
      const listEl = document.getElementById('vb-cm-list');
      if (listEl && !cmStateV3) listEl.innerHTML = '<p style="text-align:center;color:#ef4444;font-size:12px;padding:16px;">Could not load missions. Check your connection.</p>';
    }
  };

  window.vbRecordCreatorMilestone = async (type) => {
    const user = auth.currentUser;
    if (!user || !['post', 'reel', 'story'].includes(type)) return;
    if (!cmStateV3 || !cmStateV3.initialized) await window.vbLoadCreatorMilestones();
    if (!cmStateV3) cmStateV3 = defaultCmState();
    const nowMs = Date.now();
    const todayKey = dateKeyOffset(0, nowMs);
    if (type === 'post') { cmStateV3.totalPosts += 1; window.vbAwardActivityXp(15, 'Post Upload'); }
    else if (type === 'reel') { cmStateV3.totalReels += 1; window.vbAwardActivityXp(20, 'Reel Upload'); }
    else if (type === 'story') {
      const sSet = new Set(cmStateV3.storyDates || []);
      sSet.add(todayKey);
      cmStateV3.storyDates = Array.from(sSet).sort().slice(-120);
      cmStateV3.lastStoryDate = todayKey;
      window.vbAwardActivityXp(10, 'Story Upload');
    }
    const ev = evalMilestonesV3(cmStateV3, nowMs);
    await setDoc(doc(db, 'users', user.uid), { creatorMilestones: cmStateV3 }, { merge: true }).catch(() => {});
    renderMilestonesV3();
    if (ev.newlyCompleted.length > 0) {
      const first = ev.newlyCompleted[0];
      window.showToast(`🎉 Mission Complete (${first.title})! Open Wallet within 24h to claim ₹${first.rupees}!`);
    }
  };

  window.vbClaimCreatorMilestone = async (milestoneId) => {
    const user = auth.currentUser;
    if (!user || !milestoneId) return;
    const def = CREATOR_MILESTONES_V3.find(x => x.id === milestoneId);
    if (!def) return;
    if (!navigator.onLine) return window.showToast('Please connect to the internet to claim rewards.');
    if (cmClaimingV3.has(milestoneId)) return;

    cmClaimingV3.add(milestoneId);
    renderMilestonesV3();
    try {
      const txResult = await runTransaction(db, async (transaction) => {
        const userRef = doc(db, 'users', user.uid);
        const snap = await transaction.get(userRef);
        if (!snap.exists()) throw new Error('USER_NOT_FOUND');
        const uData = snap.data() || {};
        const state = normalizeCm(uData.creatorMilestones);
        const nowMs = Date.now();
        const activeStreak = calcStreak(state.storyDates, nowMs);
        state.storyStreak = activeStreak;
        const m = state.milestones[milestoneId];
        if (!m) throw new Error('INVALID_MILESTONE');
        if (m.status === 'claimed') throw new Error('ALREADY_CLAIMED');
        if (m.status === 'expired') throw new Error('EXPIRED');
        if (getProgressV3(state, def, activeStreak) < def.target && m.status !== 'claimable') throw new Error('NOT_COMPLETED');
        if (!m.completedAt) { m.completedAt = nowMs; m.expiresAt = nowMs + EXPIRE_MS; m.status = 'claimable'; }
        if (m.expiresAt && nowMs >= m.expiresAt) {
          m.status = 'expired'; m.expiredAt = nowMs; state.updatedAt = nowMs;
          transaction.update(userRef, { creatorMilestones: state });
          return { expired: true, state };
        }
        // Instant claim — no 5-day story streak gate required!
        m.status = 'claimed'; m.claimedAt = nowMs; state.updatedAt = nowMs;
        const newBalance = Number(uData.walletBalance || 0) + def.coins;
        transaction.update(userRef, { walletBalance: newBalance, creatorMilestones: state });
        return { expired: false, newBalance, state, nowMs };
      });

      cmStateV3 = txResult.state;
      if (txResult.expired) {
        window.showToast('⌛ 24-hour claim window expired for this reward.');
      } else {
        if (typeof window.vbSyncWalletBalance === 'function') window.vbSyncWalletBalance(txResult.newBalance);
        try {
          await addDoc(collection(db, `users/${user.uid}/transactions`), {
            title: `Milestone Reward: ${def.labelEn} (₹${def.rupees})`,
            amount: def.coins, type: 'earn', status: 'Paid', timestamp: txResult.nowMs
          });
        } catch (txErr) { console.error('Milestone tx log failed:', txErr); }
        window.showToast(`🎉 Claimed ₹${def.rupees} (${def.coins.toLocaleString()} Coins) to your Wallet!`);
      }
    } catch (e) {
      const msg = String(e?.message || '');
      if (msg === 'ALREADY_CLAIMED') window.showToast('You have already claimed this one-time reward.');
      else if (msg === 'EXPIRED') window.showToast('⌛ 24-hour claim window expired.');
      else if (msg === 'NOT_COMPLETED') window.showToast('Complete this milestone first to claim.');
      else window.showToast('Could not claim reward. Please try again.');
    } finally {
      cmClaimingV3.delete(milestoneId);
      renderMilestonesV3();
    }
  };

  /* =========================================================
     UPDATES 2, 3, 8 & 10: WITHDRAWAL RULES, 15-DAY STREAK,
     10% CHARGE, UPI-ONLY KYC, LEVEL LIMITS & LIVE TRACKING
     ========================================================= */
  let myWithdrawRequests = [];
  let withdrawLiveUnsub = null;

  function normalizeWithdrawStatus(raw) {
    const s = String(raw || 'Pending');
    if (s === 'Verified' || s === 'Paid') return 'Paid';
    if (s === 'Processing' || s === 'In Progress') return 'Processing';
    if (s === 'Rejected') return 'Rejected';
    return 'Pending';
  }

  function hasActiveUnpaidWithdrawal() {
    return myWithdrawRequests.some(r => {
      const st = normalizeWithdrawStatus(r.status);
      return st === 'Pending' || st === 'Processing';
    });
  }

  function buildLiveWithdrawalCardHTML(req) {
    const st = normalizeWithdrawStatus(req.status);
    const gross = Number(req.grossAmountINR ?? req.amountINR ?? (Number(req.amountCoins || 0) / 100));
    const fee = req.feeINR !== undefined ? Number(req.feeINR) : Number((gross * WITHDRAW_FEE_PERCENT / 100).toFixed(2));
    const net = req.netAmountINR !== undefined ? Number(req.netAmountINR) : Number((gross - fee).toFixed(2));
    const upi = req.upiId || req.phone || 'N/A';
    const dt = req.timestamp ? new Date(req.timestamp).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';

    const chipCls = st.toLowerCase();
    const chipLabel = st === 'Paid' ? '<i class="fa-solid fa-circle-check"></i> Paid'
      : st === 'Processing' ? '<i class="fa-solid fa-spinner fa-spin"></i> Processing'
      : st === 'Rejected' ? '<i class="fa-solid fa-circle-xmark"></i> Rejected'
      : '<i class="fa-solid fa-clock"></i> Pending';

    const s1 = st === 'Pending' ? 'current' : 'done';
    const s2 = st === 'Processing' ? 'current is-proc' : (st === 'Paid' ? 'done' : '');
    const s3 = st === 'Paid' ? 'done' : '';

    const stepperHtml = st === 'Rejected'
      ? `<div class="vb-wd-rejected-note"><i class="fa-solid fa-rotate-left"></i> Request was rejected. ${Number(req.amountCoins || 0).toLocaleString()} Coins have been refunded to your wallet.</div>`
      : `
        <div class="vb-wd-stepper">
          <div class="vb-wd-step ${s1}">
            <div class="vb-wd-step-circle">${s1 === 'done' ? '<i class="fa-solid fa-check"></i>' : '1'}</div>
            <div class="vb-wd-step-lbl">Pending</div>
          </div>
          <div class="vb-wd-step ${s2}">
            <div class="vb-wd-step-circle">${s2 === 'done' ? '<i class="fa-solid fa-check"></i>' : (st === 'Processing' ? '<i class="fa-solid fa-gear fa-spin"></i>' : '2')}</div>
            <div class="vb-wd-step-lbl">Processing</div>
          </div>
          <div class="vb-wd-step ${s3}">
            <div class="vb-wd-step-circle">${s3 === 'done' ? '<i class="fa-solid fa-check"></i>' : '3'}</div>
            <div class="vb-wd-step-lbl">Paid</div>
          </div>
        </div>`;

    return `
      <div class="vb-wd-track-card status-${chipCls}">
        <div class="vb-wd-track-head">
          <div>
            <div class="vb-wd-track-amt">₹${net.toFixed(2)} <small style="font-size:11.5px;font-weight:700;color:#64748b;">Net Payout</small></div>
            <div class="vb-wd-track-sub">${st === 'Pending' || st === 'Processing' ? '<span class="vb-live-pulse-dot" style="margin-right:5px;"></span>Live Tracking • ' : ''}${esc(dt)}</div>
          </div>
          <span class="vb-wd-status-chip ${chipCls}">${chipLabel}</span>
        </div>
        ${stepperHtml}
        <div class="vb-wd-track-grid">
          <div><span>UPI ID</span><strong>${esc(upi)}</strong></div>
          <div><span>Account Holder</span><strong>${esc(req.fullName || 'User')}</strong></div>
          <div><span>Requested (Gross)</span><strong>₹${gross.toFixed(2)} (${Number(req.amountCoins || 0).toLocaleString()} 🪙)</strong></div>
          <div><span>10% Server &amp; Transparency Fee</span><strong style="color:#dc2626;">-₹${fee.toFixed(2)}</strong></div>
        </div>
      </div>`;
  }

  window.vbRenderLiveWithdrawalTracking = () => {
    const liveBox = document.getElementById('vb-live-withdraw-tracker');
    const histBox = document.getElementById('vb-history-withdrawals-container');
    const activeReq = myWithdrawRequests.find(r => ['Pending', 'Processing'].includes(normalizeWithdrawStatus(r.status)));

    if (liveBox) {
      if (activeReq) {
        liveBox.classList.remove('hidden');
        liveBox.innerHTML = buildLiveWithdrawalCardHTML(activeReq);
      } else {
        liveBox.classList.add('hidden');
        liveBox.innerHTML = '';
      }
    }

    if (histBox) {
      if (!myWithdrawRequests.length) {
        histBox.innerHTML = '<div style="text-align:center;padding:18px;background:#fff;border-radius:16px;border:1px dashed rgba(212,175,55,.4);color:#8892a6;font-size:12.5px;">No withdrawal requests yet.</div>';
      } else {
        histBox.innerHTML = myWithdrawRequests.slice(0, 15).map(buildLiveWithdrawalCardHTML).join('');
      }
    }

    window.vbRefreshWalletEligibilityUI();
  };

  window.vbRefreshWalletEligibilityUI = () => {
    const streak = window.vbGetCurrentStoryStreak();
    const lvl = window.vbGetUserLevelInfo(auth.currentUser?.uid);
    const unlocked = streak >= WITHDRAW_REQUIRED_STREAK;
    const activeLock = hasActiveUnpaidWithdrawal();

    const badge = document.getElementById('vb-wd-streak-badge');
    const fill = document.getElementById('vb-wd-streak-fill');
    const sub = document.getElementById('vb-wd-streak-sub');
    const lvlEl = document.getElementById('vb-wd-level-badge');
    const mainBtn = document.getElementById('vb-main-withdraw-btn');

    if (badge) {
      badge.className = `vb-wd-streak-badge ${unlocked ? 'unlocked' : 'locked'}`;
      badge.textContent = unlocked ? `${streak} Days • Unlocked ✓` : `${streak} / ${WITHDRAW_REQUIRED_STREAK} Days`;
    }
    if (fill) fill.style.width = `${Math.min(100, Math.round((streak / WITHDRAW_REQUIRED_STREAK) * 100))}%`;
    if (sub) {
      sub.textContent = unlocked
        ? 'Your 15-day Story Streak is active! You are eligible to withdraw.'
        : `Complete ${Math.max(0, WITHDRAW_REQUIRED_STREAK - streak)} more consecutive story day(s) to unlock withdrawals.`;
    }
    if (lvlEl) {
      lvlEl.innerHTML = `<i class="fa-solid ${lvl.icon}"></i> Level ${lvl.level} (${lvl.name}) • Limit: <b>${lvl.limitLabel}</b>`;
    }
    if (mainBtn) {
      mainBtn.classList.toggle('is-locked', activeLock || !unlocked);
      if (activeLock) {
        mainBtn.innerHTML = '<i class="fa-solid fa-clock"></i> Withdrawal Active • Track Live';
      } else if (!unlocked) {
        mainBtn.innerHTML = `<i class="fa-solid fa-lock"></i> Need 15-Day Story Streak (${streak}/15)`;
      } else {
        mainBtn.innerHTML = 'Withdraw via UPI <i class="fa-solid fa-arrow-right"></i>';
      }
    }
  };

  window.vbUpdateWithdrawFeePreview = () => {
    const amtInput = document.getElementById('withdraw-amount');
    const raw = parseFloat(amtInput?.value || '0');
    const gross = (isFinite(raw) && raw > 0) ? raw : 0;
    const fee = Number((gross * WITHDRAW_FEE_PERCENT / 100).toFixed(2));
    const net = Math.max(0, Number((gross - fee).toFixed(2)));
    const gEl = document.getElementById('vb-wd-calc-gross');
    const fEl = document.getElementById('vb-wd-calc-fee');
    const nEl = document.getElementById('vb-wd-calc-net');
    if (gEl) gEl.textContent = `₹${gross.toFixed(2)}`;
    if (fEl) fEl.textContent = `-₹${fee.toFixed(2)}`;
    if (nEl) nEl.textContent = `₹${net.toFixed(2)}`;
  };

  async function getFreshWalletCoins(uid) {
    const snap = await getDoc(doc(db, 'users', uid));
    return snap.exists() ? Number(snap.data()?.walletBalance || 0) : 0;
  }

  window.requestWithdraw = async () => {
    const user = auth.currentUser;
    if (!user) return;

    if (hasActiveUnpaidWithdrawal()) {
      window.showToast('You already have an active withdrawal. Please wait until it is marked Paid.');
      document.getElementById('vb-live-withdraw-tracker')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    const streak = window.vbGetCurrentStoryStreak();
    if (streak < WITHDRAW_REQUIRED_STREAK) {
      window.showToast(`At least a 15-day consecutive Story Streak is required to withdraw (Current: ${streak}/15 days).`);
      return;
    }

    const lvl = window.vbGetUserLevelInfo(user.uid);
    const coins = await getFreshWalletCoins(user.uid);
    if (typeof window.vbSyncWalletBalance === 'function') window.vbSyncWalletBalance(coins);
    const availINR = Math.floor((coins / 100) * 100) / 100;

    if (availINR < lvl.minWithdraw) {
      window.showToast(`Level ${lvl.level} minimum withdrawal is ₹${lvl.minWithdraw}. Your available balance is ₹${availINR.toFixed(2)}.`);
      return;
    }

    try {
      const qSnap = await getDocs(query(collection(db, 'withdraw_requests'), where('uid', '==', user.uid)));
      const hasUnpaid = qSnap.docs.some(d => ['Pending', 'Processing', 'In Progress'].includes(d.data()?.status || 'Pending'));
      if (hasUnpaid) {
        window.showToast('An unpaid withdrawal is already in progress. Wait until it is Paid.');
        return;
      }
    } catch (e) {}

    const maxAllowed = lvl.maxWithdraw === Infinity ? availINR : Math.min(availINR, lvl.maxWithdraw);
    const pill = document.getElementById('vb-withdraw-limit-pill');
    const amtInput = document.getElementById('withdraw-amount');
    const hint = document.getElementById('vb-withdraw-amount-hint');

    if (pill) {
      pill.innerHTML = `<i class="fa-solid ${lvl.icon}"></i> <b>Level ${lvl.level} (${lvl.name})</b> • Allowed Range: <b>${lvl.limitLabel}</b><br>Available Balance: <b>₹${availINR.toFixed(2)}</b> (${coins.toLocaleString()} Coins)`;
    }
    if (amtInput) {
      amtInput.min = String(lvl.minWithdraw);
      amtInput.max = String(Math.floor(maxAllowed));
      amtInput.value = String(Math.floor(maxAllowed));
    }
    if (hint) {
      hint.textContent = lvl.maxWithdraw === Infinity
        ? `Enter ₹${lvl.minWithdraw} or more (up to ₹${Math.floor(availINR)} available).`
        : `Enter between ₹${lvl.minWithdraw} and ₹${Math.floor(maxAllowed)} (Level ${lvl.level} limit).`;
    }
    window.vbUpdateWithdrawFeePreview();
    document.getElementById('withdraw-kyc-modal')?.classList.remove('hidden');
  };

  function bindV3WithdrawForm() {
    const oldForm = document.getElementById('withdraw-kyc-form');
    if (!oldForm || oldForm.dataset.vbV3Bound === '1') return;
    const newForm = oldForm.cloneNode(true);
    newForm.dataset.vbV3Bound = '1';
    oldForm.parentNode.replaceChild(newForm, oldForm);

    newForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const user = auth.currentUser;
      if (!user) return;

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

      const lvl = window.vbGetUserLevelInfo(user.uid);
      if (amountINR < lvl.minWithdraw) {
        return window.showToast(`Level ${lvl.level} minimum withdrawal is ₹${lvl.minWithdraw}.`);
      }
      if (lvl.maxWithdraw !== Infinity && amountINR > lvl.maxWithdraw) {
        return window.showToast(`Level ${lvl.level} maximum withdrawal is ₹${lvl.maxWithdraw} per request.`);
      }

      const submitBtn = newForm.querySelector('button[type="submit"]');
      if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Submitting...'; }

      try {
        const existingSnap = await getDocs(query(collection(db, 'withdraw_requests'), where('uid', '==', user.uid)));
        const activeExists = existingSnap.docs.some(d => ['Pending', 'Processing', 'In Progress'].includes(d.data()?.status || 'Pending'));
        if (activeExists) throw new Error('ACTIVE_REQUEST');

        const freshCoins = await getFreshWalletCoins(user.uid);
        const requestedCoins = Math.round(amountINR * 100);
        if (requestedCoins > freshCoins) throw new Error('INSUFFICIENT_BALANCE');

        const feeINR = Number((amountINR * WITHDRAW_FEE_PERCENT / 100).toFixed(2));
        const netAmountINR = Number((amountINR - feeINR).toFixed(2));
        const nowMs = Date.now();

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

        const newWallet = Math.max(0, freshCoins - requestedCoins);
        await updateDoc(doc(db, 'users', user.uid), { walletBalance: newWallet });
        if (typeof window.vbSyncWalletBalance === 'function') window.vbSyncWalletBalance(newWallet);

        document.getElementById('withdraw-kyc-modal')?.classList.add('hidden');
        document.getElementById('withdraw-success-modal')?.classList.remove('hidden');
        newForm.reset();
        window.switchUwTab('history');
        setTimeout(() => document.getElementById('withdraw-success-modal')?.classList.add('hidden'), 3000);
        window.showToast('✅ Withdrawal request submitted! Track status live in Wallet.');
      } catch (err) {
        if (err.message === 'ACTIVE_REQUEST') window.showToast('You already have an unpaid withdrawal. Wait until it is Paid.');
        else if (err.message === 'INSUFFICIENT_BALANCE') window.showToast('Insufficient wallet balance for this amount.');
        else { console.error(err); window.showToast('Failed to submit withdrawal. Please try again.'); }
      } finally {
        if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = 'Submit Withdrawal Request'; }
      }
    });
  }

  function startLiveWithdrawalListener(user) {
    if (withdrawLiveUnsub) { withdrawLiveUnsub(); withdrawLiveUnsub = null; }
    myWithdrawRequests = [];
    if (!user) return;
    withdrawLiveUnsub = onSnapshot(query(collection(db, 'withdraw_requests'), where('uid', '==', user.uid), limit(15)), (snap) => {
      myWithdrawRequests = snap.docs
        .map(d => ({ id: d.id, ...d.data() }))
        .sort((a, b) => Number(b.timestamp || 0) - Number(a.timestamp || 0));
      window.vbRenderLiveWithdrawalTracking();
    }, (err) => console.warn('Withdrawal live listener warning:', err));
  }

  window.copyUpiText = async (upi) => {
    try { await navigator.clipboard.writeText(upi); window.showToast(`📋 Copied UPI: ${upi}`); }
    catch (e) { window.showToast(upi); }
  };

  window.loadAdminWithdrawals = async () => {
    const container = document.getElementById('admin-withdrawals-list');
    if (!container) return;
    container.innerHTML = '<div class="spinner" style="margin:20px auto;"></div>';
    try {
      const snap = await getDocs(query(collection(db, 'withdraw_requests'), orderBy('timestamp', 'desc'), limit(60)));
      container.innerHTML = '';
      if (snap.empty) {
        container.innerHTML = '<p style="text-align:center;color:#8892a6;padding:20px;">No withdrawal requests.</p>';
        return;
      }
      snap.forEach(docSnap => {
        const data = docSnap.data();
        const st = normalizeWithdrawStatus(data.status);
        const gross = Number(data.grossAmountINR ?? data.amountINR ?? (Number(data.amountCoins || 0) / 100));
        const fee = data.feeINR !== undefined ? Number(data.feeINR) : Number((gross * WITHDRAW_FEE_PERCENT / 100).toFixed(2));
        const net = data.netAmountINR !== undefined ? Number(data.netAmountINR) : Number((gross - fee).toFixed(2));
        const upi = data.upiId || data.phone || 'N/A';
        const dt = data.timestamp ? new Date(data.timestamp).toLocaleString('en-US') : '';

        const card = document.createElement('div');
        card.className = `vb-wd-track-card status-${st.toLowerCase()}`;
        card.innerHTML = `
          <div class="vb-wd-track-head">
            <div>
              <div style="font-weight:800;font-size:15px;color:#0f172a;">${esc(data.fullName || 'Unknown User')} <span class="vb-level-pill lvl-${data.userLevel || 1}">LVL ${data.userLevel || 1}</span></div>
              <div style="font-size:12px;color:#475569;margin-top:4px;display:flex;align-items:center;gap:6px;">
                <span>UPI: <b>${esc(upi)}</b></span>
                <button type="button" onclick="window.copyUpiText('${esc(upi).replace(/'/g, "\\'")}')" style="border:1px solid #cbd5e1;background:#f8fafc;border-radius:6px;padding:2px 7px;font-size:10.5px;cursor:pointer;">Copy</button>
              </div>
              <div style="font-size:11px;color:#64748b;margin-top:3px;">${esc(dt)}</div>
            </div>
            <span class="vb-wd-status-chip ${st.toLowerCase()}">${st}</span>
          </div>
          <div class="vb-wd-track-grid" style="margin-bottom:10px;">
            <div><span>Gross Requested</span><strong>₹${gross.toFixed(2)} (${Number(data.amountCoins || 0).toLocaleString()} 🪙)</strong></div>
            <div><span>10% Charge</span><strong style="color:#dc2626;">-₹${fee.toFixed(2)}</strong></div>
            <div><span>Net Payable to UPI</span><strong style="color:#059669;font-size:14px;">₹${net.toFixed(2)}</strong></div>
            <div><span>Status</span><strong>${st}</strong></div>
          </div>
          <div class="vb-admin-wd-actions" style="display:flex;gap:8px;flex-wrap:wrap;"></div>`;

        const act = card.querySelector('.vb-admin-wd-actions');
        if (st === 'Pending') {
          const procBtn = document.createElement('button');
          procBtn.className = 'action-btn';
          procBtn.style.cssText = 'flex:1;background:#2563eb !important;color:#fff !important;border:0 !important;';
          procBtn.textContent = 'Mark Processing';
          procBtn.onclick = () => window.resolveWithdrawal(docSnap.id, data, 'Processing');
          act.appendChild(procBtn);
        }
        if (st === 'Pending' || st === 'Processing') {
          const paidBtn = document.createElement('button');
          paidBtn.className = 'action-btn';
          paidBtn.style.cssText = 'flex:1;background:#059669 !important;color:#fff !important;border:0 !important;';
          paidBtn.textContent = 'Mark Paid';
          paidBtn.onclick = () => window.resolveWithdrawal(docSnap.id, data, 'Paid');

          const rejBtn = document.createElement('button');
          rejBtn.className = 'action-btn';
          rejBtn.style.cssText = 'flex:1;background:#dc2626 !important;color:#fff !important;border:0 !important;';
          rejBtn.textContent = 'Reject & Refund';
          rejBtn.onclick = () => window.resolveWithdrawal(docSnap.id, data, 'Rejected');

          act.append(paidBtn, rejBtn);
        }
        container.appendChild(card);
      });
    } catch (e) {
      console.error(e);
      container.innerHTML = '<p style="text-align:center;color:#ef4444;">Failed to load withdrawal requests.</p>';
    }
  };

  window.resolveWithdrawal = async (requestId, data, newStatus) => {
    try {
      const requestRef = doc(db, 'withdraw_requests', requestId);
      const fresh = await getDoc(requestRef);
      const curSt = normalizeWithdrawStatus(fresh.data()?.status);
      if (!fresh.exists() || curSt === 'Paid' || curSt === 'Rejected') {
        window.showToast('This request is already finalized.');
        return window.loadAdminWithdrawals();
      }
      await updateDoc(requestRef, { status: newStatus, updatedAt: Date.now(), ...(newStatus === 'Paid' || newStatus === 'Rejected' ? { resolvedAt: Date.now() } : {}) });
      if (data.transactionId) {
        await updateDoc(doc(db, `users/${data.uid}/transactions`, data.transactionId), { status: newStatus }).catch(() => {});
      }
      if (newStatus === 'Rejected') {
        const userRef = doc(db, 'users', data.uid);
        const userSnap = await getDoc(userRef);
        if (userSnap.exists()) {
          const refundCoins = Number(data.amountCoins || 0);
          await updateDoc(userRef, { walletBalance: Number(userSnap.data().walletBalance || 0) + refundCoins });
          await addDoc(collection(db, `users/${data.uid}/transactions`), {
            title: 'Withdrawal Refund', amount: refundCoins, type: 'earn', status: 'Rejected', timestamp: Date.now()
          });
        }
      }
      window.showToast(
        newStatus === 'Processing' ? 'Status updated to Processing (Live).'
        : newStatus === 'Paid' ? 'Withdrawal marked as Paid!'
        : 'Withdrawal rejected and coins refunded.'
      );
      window.loadAdminWithdrawals();
    } catch (e) {
      console.error(e);
      window.showToast('Could not update withdrawal status.');
    }
  };

  // Boot & Profile Sync
  bindV3WithdrawForm();
  let _lvlRaf = null;
  new MutationObserver(() => {
    if (_lvlRaf) return;
    _lvlRaf = requestAnimationFrame(() => {
      _lvlRaf = null;
      if (document.getElementById('profile-page')?.classList.contains('active')) {
        window.vbRenderProfileLevelUI();
      }
    });
  }).observe(document.body, { childList: true, subtree: true });

  onAuthStateChanged(auth, (user) => {
    if (user) {
      window.vbLoadCreatorMilestones();
      startLiveWithdrawalListener(user);
      setTimeout(() => {
        const info = window.vbGetUserLevelInfo(user.uid);
        myLastKnownLevel = info.level;
        window.vbRenderProfileLevelUI();
        window.vbRefreshWalletEligibilityUI();
        if (window.vbAllAds && window.vbAllAds.length) window.vbFillAllAdSlots();
      }, 900);
    } else {
      cmStateV3 = null;
      myLastKnownLevel = null;
      window._vbCreatorMilestoneReady = false;
      window.vbStopMilestoneTicker();
      window.vbUpdateTopMissionDot();
      startLiveWithdrawalListener(null);
    }
  });
})();
// =========================================================================
// VIBELY UNITY ADS INTEGRATION MODULE (4 PLACEMENTS)
// 1) 20 Rewarded Ads -> 1 Instant Withdraw (Alternative to 15-day Streak)
// 2) Daily 3 Posts Limit -> 1 Rewarded Ad = +1 Extra Post (Unlimited)
// 3) Plus (+) Icon -> 2-3 Interstitial Ads per session
// 4) Floating Earning Widget -> Interstitial Ad on tap
// =========================================================================
(function initVibelyUnityAdsModule() {
  const WITHDRAW_ADS_TARGET = 20;
  const PLUS_SESSION_MAX_ADS = 3;          // অ্যাপ সেশনে প্লাস বাটনে সর্বোচ্চ ৩ বার অ্যাড
  const PLUS_TRIGGER_CLICKS = [1, 3, 5];   // ১ম, ৩য় ও ৫ম ক্লিকে অ্যাড দেখাবে
  const FLOATING_BTN_COOLDOWN_SEC = 20;    // স্প্যাম থেকে বাঁচাতে ২০ সেকেন্ড বিরতি (প্রতি ক্লিকে চাইলে 0 দিন)

  let plusClickCount = 0;
  let plusAdCount = 0;
  let lastFloatingAdTime = 0;
  let pendingPlusAction = null;
  let pendingWalletAction = null;

  let withdrawAdState = { count: 0, unlocked: false };
  window.vbExtraPostsToday = 0;

  function todayKey() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function hasNativeAds() {
    return !!(window.AndroidAds && typeof window.AndroidAds.showRewarded === 'function');
  }

  function countMyPostsToday() {
    if (!currentUser) return 0;
    const todayStr = new Date().toDateString();
    let cnt = 0;
    (window.allPosts || allPosts || []).forEach(p => {
      if (p.uid === currentUser.uid && p.timestamp) {
        const pStr = p.timestamp.toMillis
          ? new Date(p.timestamp.toMillis()).toDateString()
          : new Date(p.timestamp).toDateString();
        if (pStr === todayStr) cnt++;
      }
    });
    return cnt;
  }

  // ---- Firestore + LocalStorage Sync ----
  async function loadUserAdStates(user) {
    if (!user) return;
    const wdLsKey = `vb_wd_ads_${user.uid}`;
    const postLsKey = `vb_extra_posts_${user.uid}_${todayKey()}`;
    try {
      const cachedWd = JSON.parse(localStorage.getItem(wdLsKey) || 'null');
      if (cachedWd) withdrawAdState = { count: Number(cachedWd.count || 0), unlocked: !!cachedWd.unlocked };
      window.vbExtraPostsToday = Number(localStorage.getItem(postLsKey) || 0);
    } catch (e) {}

    try {
      const d = await window.vbGetOwnUserData(user.uid);
      if (d) {
        if (d.unityWithdrawAds) {
          withdrawAdState = {
            count: Math.max(withdrawAdState.count, Number(d.unityWithdrawAds.count || 0)),
            unlocked: !!d.unityWithdrawAds.unlocked
          };
        }
        if (d.unityExtraPosts && d.unityExtraPosts.date === todayKey()) {
          window.vbExtraPostsToday = Math.max(window.vbExtraPostsToday, Number(d.unityExtraPosts.extra || 0));
        }
      }
    } catch (e) {}
    window._vbWithdrawAdState = { ...withdrawAdState };
    try { localStorage.setItem(wdLsKey, JSON.stringify(withdrawAdState)); } catch (e) {}
    renderWithdrawAdCard();
    if (typeof window.vbRefreshWalletEligibilityUI === 'function') window.vbRefreshWalletEligibilityUI();
  }

  async function saveWithdrawAdState() {
    const user = auth.currentUser;
    if (!user) return;
    try { localStorage.setItem(`vb_wd_ads_${user.uid}`, JSON.stringify(withdrawAdState)); } catch (e) {}
    try {
      await setDoc(doc(db, 'users', user.uid), {
        unityWithdrawAds: { ...withdrawAdState, updatedAt: Date.now() }
      }, { merge: true });
    } catch (e) {}
    window._vbWithdrawAdState = { ...withdrawAdState };
    renderWithdrawAdCard();
    if (typeof window.vbRefreshWalletEligibilityUI === 'function') window.vbRefreshWalletEligibilityUI();
  }

  async function saveExtraPostSlots() {
    const user = auth.currentUser;
    if (!user) return;
    const tk = todayKey();
    try { localStorage.setItem(`vb_extra_posts_${user.uid}_${tk}`, String(window.vbExtraPostsToday)); } catch (e) {}
    try {
      await setDoc(doc(db, 'users', user.uid), {
        unityExtraPosts: { date: tk, extra: window.vbExtraPostsToday, updatedAt: Date.now() }
      }, { merge: true });
    } catch (e) {}
  }

  // ---- 1. WITHDRAWAL 20-AD ALTERNATIVE CARD ----
  function renderWithdrawAdCard() {
    const host = document.getElementById('vb-withdraw-eligibility-card');
    if (!host) return;
    let box = document.getElementById('vb-unity-withdraw-alt');
    if (!box) {
      box = document.createElement('div');
      box.id = 'vb-unity-withdraw-alt';
      box.style.cssText = 'margin-top:12px;padding-top:12px;border-top:1px dashed rgba(212,175,55,.45);';
      host.appendChild(box);
    }

    const cnt = Math.min(WITHDRAW_ADS_TARGET, Number(withdrawAdState.count || 0));
    const pct = Math.round((cnt / WITHDRAW_ADS_TARGET) * 100);
    const unlocked = !!withdrawAdState.unlocked || cnt >= WITHDRAW_ADS_TARGET;

    box.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;">
        <div style="font-size:12px;font-weight:800;color:#996515;">
          <i class="fa-solid fa-play-circle"></i> OR: Instant Withdraw via Ads
        </div>
        <span style="font-size:11px;font-weight:800;padding:3px 9px;border-radius:999px;background:${unlocked ? '#ecfdf5' : '#fdf7e3'};color:${unlocked ? '#059669' : '#996515'};border:1px solid ${unlocked ? '#a7f3d0' : 'rgba(212,175,55,.5)'};">
          ${unlocked ? '✓ 1 Withdraw Ready' : `${cnt} / ${WITHDRAW_ADS_TARGET} Ads`}
        </span>
      </div>
      <div style="width:100%;height:7px;border-radius:99px;background:#efe6cc;overflow:hidden;margin-bottom:9px;">
        <div style="height:100%;width:${unlocked ? 100 : pct}%;background:linear-gradient(90deg,#c59b27,#10b981);transition:width .3s ease;"></div>
      </div>
      ${unlocked
        ? `<button type="button" onclick="window.vbUseAdUnlockedWithdraw()" style="width:100%;padding:10px 12px;border:none;border-radius:12px;background:linear-gradient(135deg,#10b981,#059669);color:#fff;font-size:12.5px;font-weight:800;cursor:pointer;">
             <i class="fa-solid fa-unlock-keyhole"></i> Withdraw Now (20 Ads Completed!)
           </button>`
        : `<button type="button" onclick="window.vbWatchWithdrawAd()" style="width:100%;padding:10px 12px;border:none;border-radius:12px;background:linear-gradient(125deg,#a67c00,#d4af37,#f6dc7a);color:#1f1606;font-size:12.5px;font-weight:800;cursor:pointer;">
             <i class="fa-solid fa-film"></i> Watch Ad to Unlock Instant Withdraw (${cnt}/${WITHDRAW_ADS_TARGET})
           </button>`
      }
    `;
  }

  window.vbWatchWithdrawAd = () => {
    if (withdrawAdState.unlocked) {
      window.vbUseAdUnlockedWithdraw();
      return;
    }
    if (!hasNativeAds()) return;
    window.AndroidAds.showRewarded('withdraw_unlock');
  };

  window.vbUseAdUnlockedWithdraw = async () => {
    const user = auth.currentUser;
    if (!user) return;
    if (!withdrawAdState.unlocked) {
      window.showToast(`Watch ${WITHDRAW_ADS_TARGET - withdrawAdState.count} more ads to unlock.`);
      return;
    }
    try {
      const uSnap = await getDoc(doc(db, 'users', user.uid));
      const bal = Number(uSnap.exists() ? uSnap.data().walletBalance || 0 : 0);
      if (bal < 500) {
        window.showToast('Minimum withdrawal is 500 Coins (₹5).');
        return;
      }
      const activeQ = query(collection(db, 'withdraw_requests'), where('uid', '==', user.uid), where('status', 'in', ['Pending', 'Processing', 'In Progress']));
      const activeSnap = await getDocs(activeQ);
      if (!activeSnap.empty) {
        window.showToast('You already have an active withdrawal request.');
        return;
      }
      window.vbBypassStreakForWithdraw = true;
      document.getElementById('withdraw-kyc-modal')?.classList.remove('hidden');
      if (typeof window.vbUpdateWithdrawFeePreview === 'function') window.vbUpdateWithdrawFeePreview();
    } catch (e) {
      window.showToast('Could not open withdrawal form. Try again.');
    }
  };

  if (typeof window.requestWithdraw === 'function') {
    const origRequestWithdraw = window.requestWithdraw;
    window.requestWithdraw = async () => {
      if (withdrawAdState.unlocked) {
        return window.vbUseAdUnlockedWithdraw();
      }
      return origRequestWithdraw();
    };
  }

  const wdSuccessModal = document.getElementById('withdraw-success-modal');
  if (wdSuccessModal) {
    new MutationObserver(() => {
      if (!wdSuccessModal.classList.contains('hidden') && withdrawAdState.unlocked) {
        withdrawAdState = { count: 0, unlocked: false };
        window.vbBypassStreakForWithdraw = false;
        saveWithdrawAdState();
      }
    }).observe(wdSuccessModal, { attributes: true, attributeFilter: ['class'] });
  }

  // ---- 2. EXTRA POST UNLOCK (+1 PER REWARDED AD, CONTINUOUS) ----
  const origTriggerFileSelect = window.triggerFileSelect;
  window.vbPromptExtraPostAd = () => {
    const used = countMyPostsToday();
    const limitNow = 3 + (window.vbExtraPostsToday || 0);
    window.openProConfirm(
      `Today's ${limitNow} post limit reached (${used}/${limitNow}). Watch 1 short ad to unlock +1 extra post?`,
      () => {
        if (!hasNativeAds()) return;
        window.AndroidAds.showRewarded('extra_post');
      }
    );
  };

  if (typeof origTriggerFileSelect === 'function') {
    window.triggerFileSelect = (t) => {
      if (t === 'post') {
        const limitNow = 3 + (window.vbExtraPostsToday || 0);
        if (countMyPostsToday() >= limitNow) {
          document.getElementById('upload-menu-modal')?.classList.add('hidden');
          window.vbPromptExtraPostAd();
          return;
        }
      }
      return origTriggerFileSelect(t);
    };
  }

  // ---- 3. PLUS (+) ICON: 2-3 INTERSTITIAL ADS PER SESSION ----
  if (typeof window.openUploadMenu === 'function') {
    const origOpenUploadMenu = window.openUploadMenu;
    window.openUploadMenu = () => {
      plusClickCount++;
      const shouldShow =
        hasNativeAds() &&
        plusAdCount < PLUS_SESSION_MAX_ADS &&
        PLUS_TRIGGER_CLICKS.includes(plusClickCount);

      if (shouldShow) {
        plusAdCount++;
        pendingPlusAction = () => origOpenUploadMenu();
        window.AndroidAds.showInterstitial('plus_menu');
        return;
      }
      origOpenUploadMenu();
    };
  }

  // ---- 4. FLOATING EARNING WIDGET: INTERSTITIAL AD ON CLICK ----
  const floatBtn = document.getElementById('premium-earning-widget');
  if (floatBtn) {
    floatBtn.removeAttribute('onclick');
    floatBtn.addEventListener('click', (e) => {
      e.preventDefault();
      const now = Date.now();
      const cooldownOk = (now - lastFloatingAdTime) >= (FLOATING_BTN_COOLDOWN_SEC * 1000);
      if (hasNativeAds() && cooldownOk) {
        lastFloatingAdTime = now;
        pendingWalletAction = () => window.openUltraWallet && window.openUltraWallet();
        window.AndroidAds.showInterstitial('floating_wallet');
      } else if (typeof window.openUltraWallet === 'function') {
        window.openUltraWallet();
      }
    });
  }

  if (typeof window.openUltraWallet === 'function') {
    const origOpenWallet = window.openUltraWallet;
    window.openUltraWallet = () => {
      origOpenWallet();
      setTimeout(renderWithdrawAdCard, 120);
    };
  }

  // ---- CENTRAL CALLBACK FROM SKETCHWARE PRO (UNITY ADS) ----
  window.onUnityAdResult = async (adType, reason, status) => {
    if (adType === 'rewarded') {
      if (status === 'completed') {
        if (reason === 'withdraw_unlock') {
          withdrawAdState.count = Math.min(WITHDRAW_ADS_TARGET, (withdrawAdState.count || 0) + 1);
          if (withdrawAdState.count >= WITHDRAW_ADS_TARGET) {
            withdrawAdState.unlocked = true;
            window.showToast('🎉 20/20 Ads Completed! 1 Instant Withdraw Unlocked!');
          } else {
            window.showToast(`✅ Ad ${withdrawAdState.count}/${WITHDRAW_ADS_TARGET} completed!`);
          }
          await saveWithdrawAdState();
        } else if (reason === 'extra_post') {
          window.vbExtraPostsToday = (window.vbExtraPostsToday || 0) + 1;
          await saveExtraPostSlots();
          window.showToast(`🎉 +1 Extra Post unlocked! (Today's limit: ${3 + window.vbExtraPostsToday})`);
          if (typeof origTriggerFileSelect === 'function') {
            setTimeout(() => origTriggerFileSelect('post'), 350);
          }
        }
      } else if (status === 'skipped') {
        window.showToast('⚠️ Watch the full ad to get the reward.');
      }
      return;
    }

    if (adType === 'interstitial') {
      if (reason === 'plus_menu' && typeof pendingPlusAction === 'function') {
        const fn = pendingPlusAction;
        pendingPlusAction = null;
        fn();
      } else if (reason === 'floating_wallet' && typeof pendingWalletAction === 'function') {
        const fn = pendingWalletAction;
        pendingWalletAction = null;
        fn();
      }
    }
  };

  onAuthStateChanged(auth, (user) => {
    if (user) {
      loadUserAdStates(user);
    } else {
      withdrawAdState = { count: 0, unlocked: false };
      window._vbWithdrawAdState = { count: 0, unlocked: false };
      window.vbExtraPostsToday = 0;
    }
  });
})();
// =========================================================================
// VIBELY V4 FINAL UPGRADE MODULE
// 1. Clean Ad Flow (no duplicate JS "Loading video ad..." / "Ad still loading" toasts)
// 2. Smart Feed Ranking: Newest Unseen First -> Shuffled Seen Fallback
//    + Permanent Hide of Liked/Commented Items in Home & Reels ONLY
//      (Remains 100% visible in Profile & Explore/Search!)
// 3. Clean UI (removes verbose hint text & duplicate labels)
// 4. Compact 4-Tab Wallet (Wallet | Tasks | Bonus | Extra + Rules)
// 5. Daily Engagement Rewards (12:00 AM Reset) + Unclaimed Carryover +
//    Universal Rewarded-Ad Claim Gate for ALL coins across the app
// 6. 5x Harder Level System (Levels 1-5) + Fresh Level 1 Start Today
// 7. Fast Lag-Free Swipe-Up Reels + Real Video Thumbnails (No Default Play Icon)
// 8. Full-Screen Upload Preview Studio Integration
// =========================================================================
(function initVibelyV4FinalUpgrades() {
  const esc = (s) => String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const todayLocalKey = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const getItemTs = (item) => {
    const t = item?.timestamp;
    return t?.toMillis ? t.toMillis() : (typeof t === 'number' ? t : (t?.seconds ? t.seconds * 1000 : 0));
  };
  const shuffleArr = (arr) => {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const hasNativeAds = () => !!(window.AndroidAds && typeof window.AndroidAds.showRewarded === 'function');

  /* =========================================================
     1. 5x HARDER LEVEL SYSTEM + FRESH LEVEL 1 START TODAY
     ========================================================= */
  const LEVEL_SEASON_ID = 'S2_2026_12_22';
  const LEVEL_TIERS_V4 = [
    { level: 1, name: 'Starter', difficulty: '5x Hard',    xpPerPoint: 5.0,   xpSpan: 500,   startXp: 0,     minWithdraw: 5,   maxWithdraw: 100,      limitLabel: 'Up to ₹100',    icon: 'fa-seedling', bg: 'linear-gradient(135deg,#9a5b1a,#cd7f32)' },
    { level: 2, name: 'Rising',  difficulty: '5x Harder',  xpPerPoint: 12.5,  xpSpan: 1250,  startXp: 500,   minWithdraw: 100, maxWithdraw: 200,      limitLabel: '₹100 – ₹200',   icon: 'fa-bolt',     bg: 'linear-gradient(135deg,#475569,#94a3b8)' },
    { level: 3, name: 'Creator', difficulty: '5x Extreme', xpPerPoint: 30.0,  xpSpan: 3000,  startXp: 1750,  minWithdraw: 200, maxWithdraw: 500,      limitLabel: '₹200 – ₹500',   icon: 'fa-star',     bg: 'linear-gradient(135deg,#996515,#d4af37)' },
    { level: 4, name: 'Pro',     difficulty: '5x Master',  xpPerPoint: 70.0,  xpSpan: 7000,  startXp: 4750,  minWithdraw: 500, maxWithdraw: 1000,     limitLabel: '₹500 – ₹1,000', icon: 'fa-gem',      bg: 'linear-gradient(135deg,#047857,#10b981)' },
    { level: 5, name: 'Legend',  difficulty: '5x Mythic',  xpPerPoint: 150.0, xpSpan: 15000, startXp: 11750, minWithdraw: 5,   maxWithdraw: Infinity, limitLabel: 'Unlimited',     icon: 'fa-crown',    bg: 'linear-gradient(135deg,#5b21b6,#9333ea)' }
  ];

  let myLevelV4 = 1;

  function calcLevelV4(rawXp) {
    const xp = Math.max(0, Math.floor(Number(rawXp || 0)));
    let tier = LEVEL_TIERS_V4[0];
    for (let i = LEVEL_TIERS_V4.length - 1; i >= 0; i--) {
      if (xp >= LEVEL_TIERS_V4[i].startXp) { tier = LEVEL_TIERS_V4[i]; break; }
    }
    const into = Math.max(0, xp - tier.startXp);
    const points = Math.min(100, Math.floor(into / tier.xpPerPoint));
    const nextTier = LEVEL_TIERS_V4.find(t => t.level === tier.level + 1) || null;
    return {
      ...tier,
      totalXp: xp,
      points,
      pointsOutOf: 100,
      isMaxMastery: tier.level === 5 && points >= 100,
      nextTier
    };
  }

  window.vbGetUserLevelInfo = (uid, userDocOverride = null) => {
    const targetUid = uid || auth.currentUser?.uid;
    const uDoc = userDocOverride || (window.allUsers || []).find(u => (u.uid || u.id) === targetUid) || {};
    const season = uDoc?.levelSeasonV2;
    let totalXp = (season && season.seasonId === LEVEL_SEASON_ID) ? Math.max(0, Number(season.totalXp || 0)) : 0;
    if (targetUid && targetUid === auth.currentUser?.uid) {
      try {
        const localS = JSON.parse(localStorage.getItem(`vb_lvl_s2_${targetUid}`) || 'null');
        if (localS && localS.seasonId === LEVEL_SEASON_ID) {
          totalXp = Math.max(totalXp, Number(localS.totalXp || 0));
        }
      } catch (e) {}
    }
    return calcLevelV4(totalXp);
  };

  window.vbAwardActivityXp = async (deltaXp) => {
    const user = auth.currentUser;
    if (!user || !deltaXp || deltaXp <= 0) return;
    const uObj = (window.allUsers || []).find(u => (u.uid || u.id) === user.uid);
    const cur = window.vbGetUserLevelInfo(user.uid, uObj);
    const nextXp = cur.totalXp + deltaXp;
    const nextInfo = calcLevelV4(nextXp);
    const levelSeasonV2 = {
      seasonId: LEVEL_SEASON_ID,
      level: nextInfo.level,
      points: nextInfo.points,
      totalXp: nextXp,
      updatedAt: Date.now()
    };
    if (uObj) uObj.levelSeasonV2 = levelSeasonV2;
    const leveledUp = nextInfo.level > myLevelV4;
    if (leveledUp) {
      window.showToast(`🎉 Level Up! Level ${nextInfo.level} (${nextInfo.name}) — Limit: ${nextInfo.limitLabel}`);
    }
    myLevelV4 = nextInfo.level;
    try { localStorage.setItem(`vb_lvl_s2_${user.uid}`, JSON.stringify(levelSeasonV2)); } catch (e) {}
    pendingXpSync = levelSeasonV2;
    if (leveledUp) {
      flushPendingV4UserWrites(true);
    } else {
      schedulePendingV4UserWrites();
    }
    window.vbRenderProfileLevelUI();
    if (typeof window.vbRefreshWalletEligibilityUI === 'function') window.vbRefreshWalletEligibilityUI();
  };

  window.vbRenderProfileLevelUI = () => {
    const viewedUid = window.currentProfileViewUid || window.globalProfileUid || auth.currentUser?.uid;
    if (!viewedUid) return;
    const info = window.vbGetUserLevelInfo(viewedUid);
    const sig = `v4:${viewedUid}:${info.level}:${info.points}:${info.totalXp}`;

    const nameEl = document.getElementById('profile-name');
    if (nameEl) {
      let pill = nameEl.querySelector('.vb-level-pill');
      if (!pill || pill.dataset.lvlSig !== sig) {
        if (!pill) { pill = document.createElement('span'); nameEl.appendChild(pill); }
        pill.dataset.lvlSig = sig;
        pill.className = `vb-level-pill lvl-${info.level}`;
        pill.innerHTML = `<i class="fa-solid ${info.icon}"></i> LVL ${info.level}`;
      }
    }
    const card = document.getElementById('vb-profile-level-card');
    if (card && card.dataset.lvlSig !== sig) {
      card.dataset.lvlSig = sig;
      const nextText = info.nextTier
        ? `${100 - info.points} pts to Level ${info.nextTier.level}`
        : (info.isMaxMastery ? 'Max Level Achieved' : `${100 - info.points} pts to Mastery`);
      card.innerHTML = `
        <div class="vb-lvl-top">
          <div class="vb-lvl-emblem" style="background:${info.bg};">
            <i class="fa-solid ${info.icon}"></i>
            <span>LVL ${info.level}</span>
          </div>
          <div class="vb-lvl-head-info">
            <div class="vb-lvl-title-row">
              <span class="vb-lvl-name">Level ${info.level} • ${info.name}</span>
            </div>
            <div class="vb-lvl-limit-line">Withdraw Limit: <b>${info.limitLabel}</b></div>
          </div>
          <div class="vb-lvl-pts-box">
            <div class="vb-lvl-pts-num">${info.points}/100</div>
            <div class="vb-lvl-pts-lbl">Points</div>
          </div>
        </div>
        <div class="vb-lvl-bar"><div class="vb-lvl-fill" style="width:${info.points}%;background:${info.bg};"></div></div>
        <div class="vb-lvl-foot"><span>${nextText}</span></div>`;
    }
  };

  /* =========================================================
     2. SMART FEED RANKING + PERMANENT HIDE OF LIKED/COMMENTED
     ========================================================= */
  let engagedSet = new Set();
  let seenSet = new Set();

  function loadFeedPrefs(uid) {
    engagedSet = new Set();
    seenSet = new Set();
    if (!uid) return;
    try {
      const eArr = JSON.parse(localStorage.getItem(`vb_engaged_forever_${uid}`) || '[]');
      if (Array.isArray(eArr)) eArr.forEach(k => engagedSet.add(k));
    } catch (e) {}
    try {
      const sArr = JSON.parse(localStorage.getItem(`vb_seen_feed_${uid}`) || '[]');
      if (Array.isArray(sArr)) sArr.forEach(k => seenSet.add(k));
    } catch (e) {}
  }

  function saveSeenLocal(uid) {
    if (!uid) return;
    try { localStorage.setItem(`vb_seen_feed_${uid}`, JSON.stringify(Array.from(seenSet).slice(-1200))); } catch (e) {}
  }

  let engagedSyncTimer = null;
  let engagedDirty = false;
  function flushEngagedToFirestore() {
    const uid = auth.currentUser?.uid;
    if (!uid || !engagedDirty) return;
    engagedDirty = false;
    clearTimeout(engagedSyncTimer);
    engagedSyncTimer = null;
    const list = Array.from(engagedSet).slice(-1500);
    setDoc(doc(db, 'users', uid), { engagedFeedItems: list }, { merge: true }).catch(() => {});
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && engagedDirty) flushEngagedToFirestore();
  });

  function markEngagedForever(type, id) {
    const uid = auth.currentUser?.uid;
    if (!uid || !id) return;
    const key = `${type}:${id}`;
    if (engagedSet.has(key)) return;
    engagedSet.add(key);
    const list = Array.from(engagedSet).slice(-1500);
    try { localStorage.setItem(`vb_engaged_forever_${uid}`, JSON.stringify(list)); } catch (e) {}
    engagedDirty = true;
    clearTimeout(engagedSyncTimer);
    engagedSyncTimer = setTimeout(flushEngagedToFirestore, 1500);
  }

  function markFeedItemSeen(type, id) {
    const uid = auth.currentUser?.uid;
    if (!uid || !id) return;
    const key = `${type}:${id}`;
    if (seenSet.has(key)) return;
    seenSet.add(key);
    saveSeenLocal(uid);
  }

  function isEngagedForever(type, item, uid) {
    if (!uid || !item || !item.id) return false;
    if (engagedSet.has(`${type}:${item.id}`)) return true;
    if (Array.isArray(item.likes) && item.likes.includes(uid)) {
      engagedSet.add(`${type}:${item.id}`);
      return true;
    }
    if (Array.isArray(item.comments) && item.comments.some(c => c && c.uid === uid)) {
      engagedSet.add(`${type}:${item.id}`);
      return true;
    }
    return false;
  }
  window.vbIsFeedItemLiked = (type, item) => isEngagedForever(type, item, auth.currentUser?.uid);

  // Upload Policy: Newest unseen uploads FIRST -> Older unliked uploads LATER -> Liked NEVER reappear
  function orderSmartFeed(items, type, allowIds = []) {
    const uid = auth.currentUser?.uid;
    const allow = new Set(allowIds.filter(Boolean));
    const eligible = (items || []).filter(it => {
      if (!it || !it.id) return false;
      if (allow.has(it.id)) return true;
      return !isEngagedForever(type, it, uid);
    });
    const unseen = [];
    const seen = [];
    eligible.forEach(it => {
      if (allow.has(it.id) || !seenSet.has(`${type}:${it.id}`)) unseen.push(it);
      else seen.push(it);
    });
    unseen.sort((a, b) => getItemTs(b) - getItemTs(a));
    seen.sort((a, b) => getItemTs(b) - getItemTs(a));
    return [...unseen, ...seen];
  }

  /* =========================================================
     3. REAL VIDEO THUMBNAIL CACHE (ZERO DEFAULT PLAY ICON)
     ========================================================= */
  const THUMB_KEY = 'vb_video_thumbs_v1';
  let thumbMap = {};
  try { thumbMap = JSON.parse(localStorage.getItem(THUMB_KEY) || '{}'); } catch (e) { thumbMap = {}; }

  function getBestThumb(url) {
    if (!url) return '';
    if (url.includes('res.cloudinary.com') && url.includes('/video/upload/')) {
      return url.replace('/video/upload/', '/video/upload/so_0,w_540,f_auto,q_auto/').replace(/\.(mp4|webm|mov|m4v)(\?.*)?$/i, '.jpg');
    }
    return thumbMap[url] || '';
  }

  function captureThumbOnce(videoEl, rawUrl) {
    if (!videoEl || !rawUrl || thumbMap[rawUrl] || rawUrl.includes('res.cloudinary.com')) return;
    if (videoEl.dataset.vbThumbGrabbed === '1') return;
    videoEl.dataset.vbThumbGrabbed = '1';
    const grab = () => {
      try {
        if (!videoEl.videoWidth || !videoEl.videoHeight) return;
        const scale = Math.min(1, 200 / Math.max(videoEl.videoWidth, videoEl.videoHeight));
        const c = document.createElement('canvas');
        c.width = Math.max(64, Math.round(videoEl.videoWidth * scale));
        c.height = Math.max(64, Math.round(videoEl.videoHeight * scale));
        c.getContext('2d').drawImage(videoEl, 0, 0, c.width, c.height);
        const dataUrl = c.toDataURL('image/jpeg', 0.65);
        if (dataUrl && dataUrl.length > 500) {
          thumbMap[rawUrl] = dataUrl;
          const keys = Object.keys(thumbMap);
          if (keys.length > 45) delete thumbMap[keys[0]];
          localStorage.setItem(THUMB_KEY, JSON.stringify(thumbMap));
          videoEl.setAttribute('poster', dataUrl);
        }
      } catch (e) {}
    };
    if (videoEl.readyState >= 2) grab();
    else videoEl.addEventListener('loadeddata', grab, { once: true });
  }

  /* =========================================================
     4. CLEAN SPONSORED AD CARD + SMART HOME FEED + FAST REELS
     ========================================================= */
  window.vbFillAllAdSlots = () => {
    const ads = Array.isArray(window.vbAllAds) ? window.vbAllAds : [];
    const topHost = document.getElementById('vibely-home-ads');
    const infeedSlots = document.querySelectorAll('#home-feed .vb-infeed-ad-slot');
    if (!ads.length) {
      if (topHost) topHost.innerHTML = '';
      infeedSlots.forEach(s => { s.innerHTML = ''; });
      return;
    }
    let deck = shuffleArr(ads), idx = 0, lastId = null;
    const pick = () => {
      if (idx >= deck.length) {
        deck = shuffleArr(ads);
        if (deck.length > 1 && deck[0].id === lastId) [deck[0], deck[1]] = [deck[1], deck[0]];
        idx = 0;
      }
      const it = deck[idx++]; lastId = it.id; return it;
    };
    const buildAd = (ad) => `
      <article class="vb-ad-card" aria-label="Sponsored">
        <div class="vb-ad-media-wrap">
          <span class="vb-ad-sponsored-pill">Sponsored</span>
          <img src="${esc(ad.imageUrl)}" alt="Sponsored" loading="lazy">
        </div>
        <div class="vb-ad-meta">
          <div class="vb-ad-meta-row">
            <div class="vb-ad-text-col">
              <div class="vb-ad-title">${esc(ad.title || 'Sponsored')}</div>
            </div>
            <a class="vb-ad-cta" href="${esc(ad.targetUrl)}" target="_blank" rel="noopener noreferrer">${esc(ad.buttonText || 'Open')}</a>
          </div>
        </div>
      </article>`;
    if (topHost) topHost.innerHTML = buildAd(pick());
    infeedSlots.forEach(s => { s.innerHTML = buildAd(pick()); });
  };

  const homeRenderedKeys = new Set();
  let homeCardRenderCount = 0;

  function releaseDistantHomeDecoders(activeCardEl) {
    const feed = document.getElementById('home-feed');
    if (!feed || !activeCardEl) return;
    const cards = Array.from(feed.querySelectorAll('.post-card'));
    const activeIdx = cards.indexOf(activeCardEl);
    if (activeIdx === -1) return;
    cards.forEach((card, idx) => {
      if (Math.abs(idx - activeIdx) <= 1) return;
      card.querySelectorAll('video').forEach(v => {
        if (v._vbCacheWarmTimer) { clearTimeout(v._vbCacheWarmTimer); v._vbCacheWarmTimer = null; }
        if (v.getAttribute('src')) {
          try { v.pause(); } catch (e) {}
          v.removeAttribute('src');
          v.dataset.vbAttachToken = '';
          try { v.load(); } catch (e) {}
        }
      });
    });
  }

  function createHomeCardElement(kind, item) {
    const u = (window.allUsers || allUsers || []).find(usr => (usr.uid || usr.id) === item.uid) || { name: 'User', avatar: 'https://picsum.photos/100' };
    const card = document.createElement('div');
    card.className = 'post-card';

    if (kind === 'post') {
      const isLiked = item.likes && item.likes.includes(currentUser.uid);
      const isOwnPost = item.uid === currentUser.uid;
      const userStories = groupedStories[item.uid] || [];
      const hasUnviewedStory = userStories.some(s => !hasViewedStory(s.id));
      const avatarHtml = hasUnviewedStory
        ? `<div class="feed-story-ring has-story"><img src="${u.avatar}"></div>`
        : `<img src="${u.avatar}" style="width:34px;height:34px;border-radius:50%;object-fit:cover;">`;
      const isVidPost = isVideoMediaUrl(item.mediaUrl);
      if (isVidPost && window.vbOffline) {
        window.vbOffline.registerMedia('post', item.id, { mediaUrl: item.mediaUrl, caption: item.caption || '', creatorName: u.name || 'Creator', creatorAvatar: u.avatar || '' });
      }
      const poster = isVidPost ? getBestThumb(item.mediaUrl) : '';
      const mediaHtml = isVidPost
        ? `<video class="post-media" data-stream-src="${item.mediaUrl}" data-vb-media-key="post:${item.id}" ${poster ? `poster="${poster}"` : ''} preload="none" playsinline webkit-playsinline controls loop ${item.musicUrl ? 'muted' : ''}></video>`
        : `<img class="post-media" src="${item.mediaUrl}" loading="lazy" decoding="async">`;
      const audioHtml = item.musicUrl ? `
        <audio id="post-audio-${item.id}" src="${item.musicUrl}" loop preload="none"></audio>
        <div class="audio-toggle-btn" onclick="togglePostAudio('${item.id}')" id="audio-btn-${item.id}"><i class="fas fa-volume-mute"></i></div>` : '';
      card.setAttribute('data-post-id', item.id);
      card.innerHTML = `
        <div class="post-header">
          <div class="post-user-info" onclick="handleFeedProfileClick('${item.uid}')">${avatarHtml}<span>${esc(u.name)}</span></div>
          <i class="fa-solid fa-ellipsis post-menu-btn" onclick="openPostMenu('${item.id}','${item.uid}',${isOwnPost})"></i>
        </div>
        <div class="post-media-wrapper" id="post-wrapper-${item.id}">${mediaHtml}${audioHtml}</div>
        ${isVidPost ? `
        <div class="vb-video-offline-bar" data-vb-ol-bar="post:${item.id}">
          <div class="vb-ol-bar-info"><span class="vb-ol-cache-tag hidden" data-vb-cache-tag="post:${item.id}">⚡ Cached</span></div>
          <button type="button" class="vb-offline-save-btn" data-vb-ol-btn="post:${item.id}" onclick="event.stopPropagation();window.vbOffline && window.vbOffline.handleButtonClick('post','${item.id}')"><i class="fa-solid fa-cloud-arrow-down"></i><span>Offline</span></button>
          <div class="vb-ol-prog"><div class="vb-ol-prog-fill"></div></div>
        </div>` : ''}
        <div class="post-actions" id="action-div-${item.id}">
          <i class="${isLiked ? 'fa-solid liked' : 'fa-regular'} fa-heart" onclick="togglePostLike('${item.id}','${item.uid}',${isLiked})" style="${isLiked ? 'color:#ef4444;' : ''}"></i>
          <i class="fa-regular fa-comment" onclick="openComments('${item.id}','${item.uid}')"></i>
          <i class="fa-regular fa-paper-plane" onclick="openShareModal('${item.id}')"></i>
        </div>
        <div class="post-likes" style="display:flex;justify-content:space-between;align-items:center;">
          <span id="likes-count-${item.id}" onclick="openPostLikes('${item.id}')">${item.likes ? item.likes.length : 0} likes</span>
          <span id="views-count-${item.id}" style="color:#8892a6;font-weight:500;"><i class="fa-solid fa-eye"></i> ${item.views || 0}</span>
        </div>
        ${item.caption ? `<div class="post-caption" style="padding-bottom:6px;"><span style="font-weight:600;">${esc(u.name)}</span> ${esc(item.caption)}</div>` : ''}
        <div style="font-size:10px;color:#8892a6;padding:0 16px 14px;font-weight:500;">${formatPostDate(item.timestamp)}</div>`;
      const wrap = card.querySelector(`#post-wrapper-${item.id}`);
      if (wrap) attachDoubleTapLike(wrap, item);
    } else {
      if (window.vbOffline) {
        window.vbOffline.registerMedia('reel', item.id, { mediaUrl: item.mediaUrl || '', caption: item.caption || '', creatorName: u.name || 'Creator', creatorAvatar: u.avatar || '' });
      }
      card.dataset.feedContentType = 'reel';
      card.dataset.feedContentId = item.id;
      const poster = getBestThumb(item.mediaUrl || '');
      card.innerHTML = `
        <div class="post-header">
          <div class="post-user-info" onclick="handleFeedProfileClick('${item.uid}')">
            <img src="${u.avatar || 'https://picsum.photos/100'}" style="width:34px;height:34px;border-radius:50%;object-fit:cover;">
            <span>${esc(u.name || 'User')} <small style="color:#c59b27;font-weight:600;">· Reel</small></span>
          </div>
          <i class="fa-solid fa-clapperboard" style="color:#c59b27;font-size:17px;"></i>
        </div>
        <div class="post-media-wrapper home-reel-preview" style="position:relative;cursor:pointer;" onclick="navigateTo('reels','${item.id}')">
          <video class="post-media home-reel-video" data-reel-preview="${item.id}" data-stream-src="${esc(item.mediaUrl || '')}" data-vb-media-key="reel:${item.id}" ${poster ? `poster="${poster}"` : ''} muted playsinline webkit-playsinline loop preload="none" style="width:100%;max-height:420px;object-fit:contain;background:#080808;"></video>
          <button type="button" aria-label="Reel sound" onclick="event.stopPropagation();window.toggleHomeReelSound('${item.id}',this)" style="position:absolute;right:12px;top:12px;z-index:4;width:38px;height:38px;border-radius:50%;border:1px solid #ffffff66;background:#0009;color:#fff;font-size:15px;"><i class="fa-solid fa-volume-xmark"></i></button>
        </div>
        <div class="vb-video-offline-bar" data-vb-ol-bar="reel:${item.id}">
          <div class="vb-ol-bar-info"><span class="vb-ol-cache-tag hidden" data-vb-cache-tag="reel:${item.id}">⚡ Cached</span></div>
          <button type="button" class="vb-offline-save-btn" data-vb-ol-btn="reel:${item.id}" onclick="event.stopPropagation();window.vbOffline && window.vbOffline.handleButtonClick('reel','${item.id}')"><i class="fa-solid fa-cloud-arrow-down"></i><span>Offline</span></button>
          <div class="vb-ol-prog"><div class="vb-ol-prog-fill"></div></div>
        </div>
        ${item.caption ? `<div class="post-caption"><strong>${esc(u.name || 'User')}</strong> ${esc(item.caption)}</div>` : ''}`;
    }
    return card;
  }

  function ensureHomeFeedObserver() {
    if (window.feedObserver) return window.feedObserver;
    window.feedObserver = new IntersectionObserver((entries) => {
      const homeActive = document.getElementById('home-page')?.classList.contains('active');
      const blocked = window.vbHasBlockingOverlay();
      entries.forEach(entry => {
        const audios = entry.target.querySelectorAll('audio');
        const videos = entry.target.querySelectorAll('video');
        if (entry.isIntersecting && homeActive && !blocked) {
          releaseDistantHomeDecoders(entry.target);
          const ft = entry.target.dataset.feedContentType;
          const fi = entry.target.dataset.feedContentId;
          const pid = entry.target.getAttribute('data-post-id');
          if (ft && fi) markFeedItemSeen(ft, fi);
          if (pid) {
            markFeedItemSeen('post', pid);
            if (!window.viewedPostsSession.has(pid) && !vbHasCountedPostView(pid)) {
              window.viewedPostsSession.add(pid);
              vbMarkCountedPostView(pid);
              const p = allPosts.find(x => x.id === pid);
              if (p) {
                p.views = (p.views || 0) + 1;
                const vEl = document.getElementById(`views-count-${pid}`);
                if (vEl) vEl.innerHTML = `<i class="fa-solid fa-eye"></i> ${p.views}`;
                updateDoc(doc(db, 'posts', pid), { views: increment(1) }).catch(() => {});
              }
            }
          }
          videos.forEach(v => {
            if (!v.muted) window.vbStopAllMedia(v, { keepMutedVideos: true });
            const rawUrl = v.dataset.streamSrc || v.getAttribute('src') || '';
            if (rawUrl && window.vbVideoCache) {
              window.vbVideoCache.attachAndPlay(v, rawUrl, { mediaKey: v.dataset.vbMediaKey || '', autoCacheDelayMs: 900 });
            } else { v.play().catch(() => {}); }
            captureThumbOnce(v, rawUrl);
          });
          audios.forEach(a => {
            window.vbStopAllMedia(a, { keepMutedVideos: true });
            a.play().then(() => {
              const b = document.getElementById(a.id.replace('post-audio-', 'audio-btn-'));
              if (b) { b.innerHTML = '<i class="fas fa-volume-up"></i>'; b.classList.add('playing'); }
            }).catch(() => {});
          });
        } else {
          audios.forEach(a => {
            if (!a.paused) {
              a.pause();
              const b = document.getElementById(a.id.replace('post-audio-', 'audio-btn-'));
              if (b) { b.innerHTML = '<i class="fas fa-volume-mute"></i>'; b.classList.remove('playing'); }
            }
          });
          videos.forEach(v => {
            if (v._vbCacheWarmTimer) { clearTimeout(v._vbCacheWarmTimer); v._vbCacheWarmTimer = null; }
            if (!v.paused) v.pause();
          });
        }
      });
    }, { root: document.getElementById('home-page'), threshold: 0.6 });
    return window.feedObserver;
  }

  function appendHomeEntries(entries) {
    const feed = document.getElementById('home-feed');
    if (!feed || !entries.length) return 0;
    const obs = ensureHomeFeedObserver();
    let added = 0;
    const loader = document.getElementById('vb-home-more-loader');
    entries.forEach(({ kind, item }) => {
      const k = `${kind}:${item.id}`;
      if (homeRenderedKeys.has(k)) return;
      homeRenderedKeys.add(k);
      const card = createHomeCardElement(kind, item);
      if (loader) feed.insertBefore(card, loader);
      else feed.appendChild(card);
      obs.observe(card);
      homeCardRenderCount++;
      added++;
      if (homeCardRenderCount % 4 === 0) {
        const slot = document.createElement('div');
        slot.className = 'vb-infeed-ad-slot';
        if (loader) feed.insertBefore(slot, loader);
        else feed.appendChild(slot);
      }
    });
    if (added > 0) {
      if (typeof window.vbFillAllAdSlots === 'function') window.vbFillAllAdSlots();
      if (window.vbOffline) window.vbOffline.refreshAllButtons();
    }
    return added;
  }

  function buildUploadOrderedHomeStream(postsList, reelsList) {
    const blockedCheck = (uid) => isUserBlockedLocally(uid) || ((allUsers.find(x => x.uid === uid)?.blockedUsers || []).includes(currentUser.uid));
    const orderedPosts = orderSmartFeed((postsList || []).filter(p => !blockedCheck(p.uid)), 'post');
    const orderedReels = orderSmartFeed((reelsList || []).filter(r => !blockedCheck(r.uid)), 'reel');

    const algoMap = typeof window.vbGetAlgoHomePriorityMap === 'function' ? window.vbGetAlgoHomePriorityMap() : {};
    const combined = [
      ...orderedPosts.map(p => ({ kind: 'post', item: p, unseen: !seenSet.has(`post:${p.id}`), ts: getItemTs(p) })),
      ...orderedReels.map(r => ({ kind: 'reel', item: r, unseen: !seenSet.has(`reel:${r.id}`), ts: getItemTs(r) }))
    ];

    const algoItems = [];
    const unseenItems = [];
    const seenItems = [];
    combined.forEach(entry => {
      const k = `${entry.kind}:${entry.item.id}`;
      if (algoMap[k]) algoItems.push({ ...entry, prio: algoMap[k] });
      else if (entry.unseen) unseenItems.push(entry);
      else seenItems.push(entry);
    });
    algoItems.sort((a, b) => b.prio - a.prio);
    unseenItems.sort((a, b) => b.ts - a.ts);
    seenItems.sort((a, b) => b.ts - a.ts); // Older unliked strictly newest-to-oldest (no liked items!)
    return [...algoItems, ...unseenItems, ...seenItems];
  }

  function renderHomeFeedV4() {
    const notice = document.getElementById('new-content-notice'); if (notice) notice.remove();
    const feed = document.getElementById('home-feed');
    if (!feed || !currentUser) return;
    if (window.feedObserver) { window.feedObserver.disconnect(); window.feedObserver = null; }
    feed.innerHTML = '';
    homeRenderedKeys.clear();
    homeCardRenderCount = 0;

    const finalStream = buildUploadOrderedHomeStream(window.allPosts || allPosts || [], window.allReelsGlobal || []);
    if (!finalStream.length) {
      feed.innerHTML = '<div style="text-align:center;padding:48px 20px;color:#8892a6;">No new unliked posts right now. Pull down to refresh!</div>';
      return;
    }
    appendHomeEntries(finalStream);
  }

  window._vbAppendHomePostsBatch = (newPosts = [], newReels = []) => {
    if (!currentUser) return 0;
    const stream = buildUploadOrderedHomeStream(newPosts, newReels);
    return appendHomeEntries(stream);
  };

  window._vbAppendHomeRecycledBatch = () => {
    if (!currentUser) return 0;
    const stream = buildUploadOrderedHomeStream(window.allPosts || allPosts || [], window.allReelsGlobal || []);
    const notYetShown = stream.filter(e => !homeRenderedKeys.has(`${e.kind}:${e.item.id}`));
    if (!notYetShown.length) return 0;
    return appendHomeEntries(notYetShown.slice(0, 10));
  };

  window._vbRenderHomeFeedV4 = renderHomeFeedV4;
  window.renderHomeFeed = renderHomeFeedV4;

  // =========================================================
  // V6 REELS ENGINE:
  // - 10-Reel Firestore Pagination on Swipe-Up (Saves Quota & Data)
  // - Strict Upload Policy: Newest First -> Older Unliked Later -> Liked NEVER Reappear
  // - Android WebView Hardware Decoder Cleanup (Zero Freeze / Smooth 60FPS Forever)
  // =========================================================
  const watchedReelsForDaily = new Set();

  function releaseDistantReelDecoders(container, activeEl) {
    if (!container || !activeEl) return;
    const items = Array.from(container.querySelectorAll('.reel-item'));
    const activeIdx = items.indexOf(activeEl);
    if (activeIdx === -1) return;
    items.forEach((el, idx) => {
      if (Math.abs(idx - activeIdx) <= 2) return;
      const v = el.querySelector('video.reel-video');
      if (!v) return;
      clearTimeout(v._vbWatchRewardTimer);
      if (v._vbCacheWarmTimer) { clearTimeout(v._vbCacheWarmTimer); v._vbCacheWarmTimer = null; }
      if (v.getAttribute('src')) {
        try { v.pause(); } catch (e) {}
        v.removeAttribute('src');
        v.dataset.vbAttachToken = '';
        try { v.load(); } catch (e) {}
      }
    });
  }

  window.loadReels = async function loadReelsV4(targetReelId = null) {
    const container = document.getElementById('reels-feed-container');
    if (!container) return;

    if (targetReelId) {
      window.vbReelsActiveTab = 'foryou';
      document.getElementById('reels-tab-foryou')?.classList.add('active');
      document.getElementById('reels-tab-following')?.classList.remove('active');
    }

    // 1. Ensure initial 10-reel batch is loaded from Firestore
    if (!window.allReelsGlobal || window.allReelsGlobal.length === 0) {
      container.innerHTML = '<div class="spinner" style="margin:48vh auto;"></div>';
      await window.vbRefreshReelsFromServer(true);
    }

    // 2. If user clicked a specific reel from Profile/Notification not in the first 10, load that 1 doc
    if (targetReelId && !(window.allReelsGlobal || []).some(r => r.id === targetReelId)) {
      try {
        const tSnap = await getDoc(doc(db, 'reels', targetReelId));
        if (tSnap.exists()) {
          window.allReelsGlobal.unshift({ id: tSnap.id, ...tSnap.data() });
        }
      } catch (e) {}
    }

    const getTabPool = (sourceList) => {
      let pool = [...(sourceList || [])].filter(r => r && r.id && !isUserBlockedLocally(r.uid));
      if (window.vbReelsActiveTab === 'following') {
        const me = (window.allUsers || []).find(u => (u.uid || u.id) === auth.currentUser?.uid);
        const fol = Array.isArray(me?.following) ? me.following : [];
        pool = pool.filter(r => fol.includes(r.uid));
      }
      return pool;
    };

    // 3. If fewer than 3 unliked eligible reels exist in the first 10 and Firestore has more, scan up to 6 extra batches (60 reels)
    for (let tries = 0; tries < 6 && window._vbHasMoreReels; tries++) {
      const curEligible = orderSmartFeed(getTabPool(window.allReelsGlobal), 'reel', targetReelId ? [targetReelId] : []);
      if (curEligible.length >= 3) break;
      const more = await window.vbLoadMoreReelsBatch();
      if (window._vbLastReelsNetError) break;
      if (!more.length && !window._vbHasMoreReels) break;
    }

    const initialPool = getTabPool(window.allReelsGlobal);
    if (window.vbReelsActiveTab === 'following' && !initialPool.length) {
      if (typeof window.vbStopAllMedia === 'function') window.vbStopAllMedia(null);
      container.innerHTML = `<div class="vb-reels-empty-state"><i class="fa-solid fa-user-group"></i><h3>No Following Reels</h3><button type="button" onclick="window.vbSwitchReelsTab('foryou')">Explore For You</button></div>`;
      return;
    }

    let ordered = orderSmartFeed(initialPool, 'reel', targetReelId ? [targetReelId] : []);
    if (typeof window.vbOrderReelsWithAlgo === 'function') ordered = window.vbOrderReelsWithAlgo(ordered);
    if (targetReelId) {
      const idx = ordered.findIndex(r => r.id === targetReelId);
      if (idx > 0) { const [t] = ordered.splice(idx, 1); ordered.unshift(t); }
    }

    container.innerHTML = '';
    if (!ordered.length) {
      if (typeof window.vbStopAllMedia === 'function') window.vbStopAllMedia(null);
      const hasAnyReels = initialPool.length > 0;
      container.innerHTML = `<div class="vb-reels-empty-state"><i class="fa-solid fa-clapperboard"></i><h3>${hasAnyReels ? 'All Reels Liked!' : 'No Reels Available'}</h3><p>${hasAnyReels ? 'You have already liked all available reels. New videos will appear here first!' : 'Upload or check back soon for new reels.'}</p><button type="button" onclick="window.vbRefreshReelsFromServer(true).then(()=>window.loadReels(null))">Refresh Reels</button></div>`;
      return;
    }

    const queuedIds = new Set(ordered.map(r => r.id));
    let rendered = 0;
    let slideSeq = 0;
    let isLoadingNextBatch = false;
    let lastRenderedReelId = null;
    const loadSessionToken = Date.now() + Math.random();
    container.dataset.vbReelSession = String(loadSessionToken);

    const setReelsLoaderVisible = (show) => {
      let el = document.getElementById('vb-reels-more-loader');
      if (show) {
        if (!el) {
          el = document.createElement('div');
          el.id = 'vb-reels-more-loader';
          el.style.cssText = 'height:76px;display:flex;align-items:center;justify-content:center;gap:8px;color:#f6dc7a;font-size:12px;font-weight:700;background:#0a0a15;';
          el.innerHTML = '<div class="spinner" style="width:20px;height:20px;border-width:2.5px;margin:0;"></div><span>Loading next 10 reels...</span>';
          container.appendChild(el);
        }
      } else if (el) {
        el.remove();
      }
    };

    const renderSingleReel = (reel, isRecycled = false) => {
      if (!reel || !reel.id) return false;
      const reelId = reel.id;
      const u = (window.allUsers || allUsers || []).find(x => (x.uid || x.id) === reel.uid) || { name: 'User', avatar: 'https://picsum.photos/100', followers: [] };
      const isLiked = reel.likes && auth.currentUser && reel.likes.includes(auth.currentUser.uid);
      const isFollowing = u.followers && auth.currentUser && u.followers.includes(auth.currentUser.uid);
      const isMyReel = auth.currentUser && reel.uid === auth.currentUser.uid;
      if (window.vbOffline) {
        window.vbOffline.registerMedia('reel', reelId, { mediaUrl: reel.mediaUrl || '', caption: reel.caption || '', creatorName: u.name || 'Creator', creatorAvatar: u.avatar || '' });
      }
      const poster = getBestThumb(reel.mediaUrl || '');
      const div = document.createElement('div');
      div.className = 'reel-item';
      div.dataset.reelId = reelId;
      div.id = (!isRecycled && !document.getElementById('reel-item-' + reelId))
        ? ('reel-item-' + reelId)
        : ('reel-slide-' + (++slideSeq));
      div.innerHTML = `
        <div class="reel-video-wrapper" style="position:relative;width:100%;height:100%;">
          <video class="reel-video" data-stream-src="${esc(reel.mediaUrl || '')}" data-vb-media-key="reel:${reelId}" ${poster ? `poster="${poster}"` : ''} loop playsinline webkit-playsinline preload="none" ${window.isReelsMuted ? 'muted' : ''}></video>
          <div class="reel-volume-indicator"><i class="fas fa-volume-up"></i></div>
          <button class="reel-sound-toggle" aria-label="Toggle sound" onclick="event.stopPropagation();window.toggleReelSound(this)" style="position:absolute;top:max(16px, env(safe-area-inset-top));right:14px;z-index:20;border:1px solid rgba(255,255,255,.45);border-radius:50%;width:40px;height:40px;background:rgba(0,0,0,.45);color:#fff;font-size:17px"><i class="fas fa-volume-up"></i></button>
          <div class="reel-overlay">
            <div class="reel-info">
              <div class="reel-user" onclick="event.stopPropagation();window.viewProfile('${reel.uid}');">
                <img src="${u.avatar || 'https://picsum.photos/100'}">
                <div style="display:flex;align-items:center;gap:8px;">
                  <span style="font-weight:600;font-size:14px;text-shadow:1px 1px 2px #000;">${esc(u.name || 'User')}</span>
                  ${!isMyReel ? `<button class="reel-follow-btn" onclick="event.stopPropagation();window.toggleReelFollow('${reel.uid}',this);">${isFollowing ? 'Following' : 'Follow'}</button>` : ''}
                </div>
              </div>
              <div style="font-size:13px;text-shadow:1px 1px 2px #000;margin-top:4px;">${esc(reel.caption || '')}</div>
            </div>
            <div class="reel-actions">
              <div class="reel-action-btn like-btn-wrap" onclick="event.stopPropagation();window.toggleReelLike('${reelId}',this)">
                <i class="${isLiked ? 'fa-solid' : 'fa-regular'} fa-heart" style="color:${isLiked ? '#ef4444' : '#fff'};"></i>
                <span class="likes-count">${(reel.likes || []).length}</span>
              </div>
              <div class="reel-action-btn" onclick="event.stopPropagation();window.openReelComments('${reelId}')">
                <i class="fa-regular fa-comment"></i>
                <span class="comments-count">${(reel.comments || []).length}</span>
              </div>
              <div class="reel-action-btn" onclick="event.stopPropagation();window.openShareModal('${reelId}','reel')">
                <i class="fa-regular fa-paper-plane"></i>
                <span>Share</span>
              </div>
              <div class="reel-action-btn vb-reel-offline-action" data-vb-ol-btn="reel:${reelId}" onclick="event.stopPropagation();window.vbOffline && window.vbOffline.handleButtonClick('reel','${reelId}')">
                <i class="fa-solid fa-cloud-arrow-down"></i>
                <span>Offline</span>
              </div>
              ${isMyReel
                ? `<div class="reel-action-btn" onclick="event.stopPropagation();window.askDeleteReel('${reelId}')" style="margin-top:4px;color:#ff6b6b;"><i class="fa-solid fa-trash-can" style="font-size:20px;"></i></div>`
                : `<div class="reel-action-btn" onclick="event.stopPropagation();window.reportReel('${reelId}','${reel.uid}')" style="color:#fff;"><i class="fa-solid fa-flag" style="font-size:19px;"></i></div>`}
            </div>
          </div>
        </div>`;

      const loader = document.getElementById('vb-reels-more-loader');
      if (loader) container.insertBefore(div, loader);
      else container.appendChild(div);
      lastRenderedReelId = reelId;

      const vidWrap = div.querySelector('.reel-video-wrapper');
      const vid = div.querySelector('.reel-video');
      const volInd = div.querySelector('.reel-volume-indicator');
      const likeBtn = div.querySelector('.like-btn-wrap');
      let lastTap = 0, tapTimeout = null;
      vidWrap.addEventListener('click', (e) => {
        if (e.target.closest('.reel-actions,.reel-user,.reel-follow-btn')) return;
        const now = Date.now();
        if (now - lastTap < 300) {
          clearTimeout(tapTimeout);
          const isCurLiked = likeBtn.querySelector('i').classList.contains('fa-solid');
          const r = vidWrap.getBoundingClientRect();
          const h = document.createElement('div');
          h.className = 'like-animation';
          h.innerHTML = `<svg viewBox="0 0 24 24" fill="#ef4444"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>`;
          h.style.left = (e.clientX - r.left) + 'px';
          h.style.top = (e.clientY - r.top) + 'px';
          h.style.position = 'absolute';
          vidWrap.appendChild(h);
          setTimeout(() => h.remove(), 600);
          if (!isCurLiked) window.toggleReelLike(reelId, likeBtn);
        } else {
          tapTimeout = setTimeout(() => {
            window.isReelsMuted = !window.isReelsMuted;
            vid.muted = window.isReelsMuted;
            volInd.innerHTML = window.isReelsMuted ? '<i class="fas fa-volume-mute"></i>' : '<i class="fas fa-volume-up"></i>';
            volInd.classList.add('show');
            setTimeout(() => volInd.classList.remove('show'), 900);
          }, 260);
        }
        lastTap = now;
      });
      if (window.reelObserver) window.reelObserver.observe(div);
      if (window.vbOffline) window.vbOffline.refreshAllButtons();
      return true;
    };

    const renderNextReel = () => {
      const uid = auth.currentUser?.uid;
      while (rendered < ordered.length) {
        const candidate = ordered[rendered++];
        if (!candidate) continue;
        // Skip anything user liked during this session (except explicit initial target)
        if (candidate.id !== targetReelId && isEngagedForever('reel', candidate, uid)) continue;
        renderSingleReel(candidate, !!candidate._vbRecycled);
        return true;
      }
      return false;
    };

    const ensureMoreReelsReady = async () => {
      if (isLoadingNextBatch || container.dataset.vbReelSession !== String(loadSessionToken)) return;
      if (rendered < ordered.length) {
        renderNextReel();
        return;
      }

      isLoadingNextBatch = true;
      try {
        // Phase A: Fetch next 10 reels from Firestore (scans up to 8 batches / 80 reels if 20+ consecutive reels were liked)
        if (window._vbHasMoreReels) {
          setReelsLoaderVisible(true);
          let appendedNew = 0;
          for (let tries = 0; tries < 8 && window._vbHasMoreReels; tries++) {
            const batch = await window.vbLoadMoreReelsBatch();
            if (container.dataset.vbReelSession !== String(loadSessionToken)) return;
            if (window._vbLastReelsNetError) break;
            const eligibleNew = orderSmartFeed(getTabPool(batch), 'reel')
              .filter(r => !queuedIds.has(r.id));
            eligibleNew.forEach(r => {
              queuedIds.add(r.id);
              ordered.push(r);
              appendedNew++;
            });
            if (appendedNew >= 2) break;
            if (!batch.length && !window._vbHasMoreReels) break;
          }
          setReelsLoaderVisible(false);
          if (appendedNew > 0) {
            renderNextReel();
            renderNextReel();
            return;
          }
          if (window._vbLastReelsNetError) {
            if (typeof window.showToast === 'function') {
              window.showToast('Network slow — swipe up again to load more reels');
            }
            return;
          }
        }

        // Phase B: All Firestore reels loaded -> Seamlessly cycle older UNLIKED reels (liked NEVER reappear!)
        if (!window._vbHasMoreReels) {
          const uid = auth.currentUser?.uid;
          const freshUnliked = getTabPool(window.allReelsGlobal)
            .filter(r => !isEngagedForever('reel', r, uid))
            .sort((a, b) => getItemTs(b) - getItemTs(a));

          if (!freshUnliked.length) {
            if (!document.getElementById('vb-reels-all-liked-end')) {
              const endDiv = document.createElement('div');
              endDiv.id = 'vb-reels-all-liked-end';
              endDiv.className = 'reel-item vb-reels-empty-state';
              endDiv.innerHTML = `<i class="fa-solid fa-heart-circle-check"></i><h3>All Caught Up!</h3><p>You've liked all available reels. Pull fresh reels when new videos are uploaded.</p><button type="button" onclick="window.vbRefreshReelsFromServer(true).then(()=>window.loadReels(null))">Check for New Reels</button>`;
              container.appendChild(endDiv);
            }
            return;
          }

          // Avoid back-to-back repeat of the exact current reel if there are 2+ unliked reels
          if (freshUnliked.length > 1 && freshUnliked[0].id === lastRenderedReelId) {
            freshUnliked.push(freshUnliked.shift());
          }
          freshUnliked.forEach(r => ordered.push({ ...r, _vbRecycled: true }));
          renderNextReel();
          renderNextReel();
        }
      } finally {
        setReelsLoaderVisible(false);
        isLoadingNextBatch = false;
      }
    };

    if (window.reelObserver) window.reelObserver.disconnect();
    window.reelObserver = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        const v = entry.target.querySelector('video.reel-video');
        const rid = entry.target.dataset.reelId || entry.target.id.replace('reel-item-', '');
        if (entry.isIntersecting) {
          if (v) {
            // Release hardware decoders on reels >2 slides away so Android WebView NEVER freezes!
            releaseDistantReelDecoders(container, entry.target);

            markFeedItemSeen('reel', rid);
            v.preload = 'auto';
            v.muted = window.isReelsMuted;
            window.vbStopAllMedia(v, { keepMutedVideos: false });
            const soundBtn = entry.target.querySelector('.reel-sound-toggle');
            if (soundBtn) soundBtn.innerHTML = window.isReelsMuted ? '<i class="fas fa-volume-mute"></i>' : '<i class="fas fa-volume-up"></i>';
            const rawUrl = v.dataset.streamSrc || v.getAttribute('src') || '';
            if (rawUrl && window.vbVideoCache) {
              window.vbVideoCache.attachAndPlay(v, rawUrl, { mediaKey: `reel:${rid}`, isReel: true, autoCacheDelayMs: 650, onPlayingFallbackMute: () => { window.isReelsMuted = false; } });
            } else if (v.paused) {
              v.play().catch(() => { v.muted = true; v.play().catch(() => {}); });
            }
            captureThumbOnce(v, rawUrl);

            clearTimeout(v._vbWatchRewardTimer);
            if (!watchedReelsForDaily.has(rid)) {
              v._vbWatchRewardTimer = setTimeout(() => {
                if (!v.paused && document.getElementById('reels-page')?.classList.contains('active')) {
                  watchedReelsForDaily.add(rid);
                  window.vbRecordDailyEngagement('reelWatch');
                }
              }, 3000);
            }

            // Ensure next 2 slides are ready; when reaching end of current 10-batch, fetch next 10!
            const n1 = entry.target.nextElementSibling?.classList?.contains('reel-item') ? entry.target.nextElementSibling : null;
            const n2 = n1?.nextElementSibling?.classList?.contains('reel-item') ? n1.nextElementSibling : null;
            if (!n1) {
              if (!renderNextReel()) ensureMoreReelsReady();
            } else if (!n2) {
              if (!renderNextReel()) ensureMoreReelsReady();
            }

            // Prefetch ONLY the immediate next reel to save mobile data & keep swipe-up instant
            const nextSlide = entry.target.nextElementSibling?.classList?.contains('reel-item') ? entry.target.nextElementSibling : null;
            const nextUrl = nextSlide?.querySelector('video.reel-video')?.dataset?.streamSrc;
            if (nextUrl && window.vbVideoCache) window.vbVideoCache.prefetchSequence([nextUrl]);
          }
        } else if (v) {
          clearTimeout(v._vbWatchRewardTimer);
          if (v._vbCacheWarmTimer) { clearTimeout(v._vbCacheWarmTimer); v._vbCacheWarmTimer = null; }
          if (!v.paused) { v.pause(); v.currentTime = 0; }
        }
      });
    }, { root: container, threshold: 0.65 });

    // Bottom swipe-up & network-reconnect auto-retry so Reels NEVER stall after a brief network drop or 80+ liked streak
    if (container._vbBottomRetryScroll) {
      container.removeEventListener('scroll', container._vbBottomRetryScroll);
    }
    if (container._vbBottomRetryTouchStart) {
      container.removeEventListener('touchstart', container._vbBottomRetryTouchStart);
    }
    if (container._vbBottomRetryTouchEnd) {
      container.removeEventListener('touchend', container._vbBottomRetryTouchEnd);
    }
    if (window._vbReelsOnlineRetry) {
      window.removeEventListener('online', window._vbReelsOnlineRetry);
    }

    let _retryTouchY = 0;
    const triggerBottomRetryIfNeeded = () => {
      if (container.dataset.vbReelSession !== String(loadSessionToken)) return;
      const nearBottom = (container.scrollTop + container.clientHeight) >= (container.scrollHeight - container.clientHeight * 1.35);
      if (nearBottom) {
        if (!renderNextReel()) ensureMoreReelsReady();
      }
    };
    container._vbBottomRetryScroll = () => {
      clearTimeout(container._vbScrollRetryTimer);
      container._vbScrollRetryTimer = setTimeout(triggerBottomRetryIfNeeded, 140);
    };
    container._vbBottomRetryTouchStart = (e) => {
      _retryTouchY = e.touches && e.touches[0] ? e.touches[0].clientY : 0;
    };
    container._vbBottomRetryTouchEnd = (e) => {
      const endY = e.changedTouches && e.changedTouches[0] ? e.changedTouches[0].clientY : _retryTouchY;
      if (_retryTouchY - endY > 36) triggerBottomRetryIfNeeded();
    };
    window._vbReelsOnlineRetry = () => {
      if (document.getElementById('reels-page')?.classList.contains('active')) {
        triggerBottomRetryIfNeeded();
      }
    };

    container.addEventListener('scroll', container._vbBottomRetryScroll, { passive: true });
    container.addEventListener('touchstart', container._vbBottomRetryTouchStart, { passive: true });
    container.addEventListener('touchend', container._vbBottomRetryTouchEnd, { passive: true });
    window.addEventListener('online', window._vbReelsOnlineRetry);

    renderNextReel();
    renderNextReel();
    renderNextReel();
    if (targetReelId) document.getElementById('reel-item-' + targetReelId)?.scrollIntoView({ block: 'start', behavior: 'auto' });
  };

  /* =========================================================
     5. DAILY ENGAGEMENT REWARDS (12:00 AM RESET + CARRYOVER)
        & UNIVERSAL AD-GATED CLAIM SYSTEM
     ========================================================= */
  const DAILY_ENG_TASKS = [
    { id: 'watch_10',   cat: 'reelWatch',   target: 10,  coins: 20,  icon: 'fa-clapperboard',     title: 'Watch 10 Reels',   unit: 'reels' },
    { id: 'watch_50',   cat: 'reelWatch',   target: 50,  coins: 100, icon: 'fa-clapperboard',     title: 'Watch 50 Reels',   unit: 'reels' },
    { id: 'watch_100',  cat: 'reelWatch',   target: 100, coins: 500, icon: 'fa-clapperboard',     title: 'Watch 100 Reels',  unit: 'reels' },
    { id: 'comment_1',  cat: 'comment',     target: 1,   coins: 10,  icon: 'fa-comment',          title: '1 Comment',        unit: 'comments' },
    { id: 'comment_10', cat: 'comment',     target: 10,  coins: 200, icon: 'fa-comment',          title: '10 Comments',      unit: 'comments' },
    { id: 'comment_50', cat: 'comment',     target: 50,  coins: 500, icon: 'fa-comment',          title: '50 Comments',      unit: 'comments' },
    { id: 'share_10',   cat: 'share',       target: 10,  coins: 50,  icon: 'fa-share-nodes',      title: 'Share 10 Videos',  unit: 'shares' },
    { id: 'share_50',   cat: 'share',       target: 50,  coins: 250, icon: 'fa-share-nodes',      title: 'Share 50 Videos',  unit: 'shares' },
    { id: 'share_100',  cat: 'share',       target: 100, coins: 500, icon: 'fa-share-nodes',      title: 'Share 100 Videos', unit: 'shares' },
    { id: 'offline_10', cat: 'offlineSave', target: 10,  coins: 100, icon: 'fa-cloud-arrow-down', title: '10 Offline Saves', unit: 'saves' }
  ];

  let engState = {
    dateKey: todayLocalKey(),
    counts: { reelWatch: 0, comment: 0, share: 0, offlineSave: 0 },
    claimedToday: {},
    pendingClaims: [],
    bonusQueue: { loginReady: false, loginClaimedDate: '', timerReadyCount: 0, dailyCreatorReady: false, dailyCreatorClaimedDate: '' }
  };

  let pendingAdClaim = null;
  let midnightTimer = null;

  function ensureMidnightRollover() {
    const tk = todayLocalKey();
    if (engState.dateKey === tk) return false;
    const existingKeys = new Set((engState.pendingClaims || []).map(p => p.uidKey));
    DAILY_ENG_TASKS.forEach(t => {
      const c = Number(engState.counts?.[t.cat] || 0);
      if (c >= t.target && !engState.claimedToday?.[t.id]) {
        const uidKey = `${engState.dateKey}:${t.id}`;
        if (!existingKeys.has(uidKey)) {
          engState.pendingClaims.push({
            uidKey,
            taskId: t.id,
            title: t.title,
            coins: t.coins,
            completedDate: engState.dateKey
          });
          existingKeys.add(uidKey);
        }
      }
    });
    if (engState.bonusQueue?.dailyCreatorReady && engState.bonusQueue?.dailyCreatorClaimedDate !== engState.dateKey) {
      const uk = `${engState.dateKey}:daily_creator`;
      if (!existingKeys.has(uk)) {
        engState.pendingClaims.push({ uidKey: uk, taskId: 'daily_creator', title: 'Daily Post Milestone Bonus', coins: 100, completedDate: engState.dateKey });
      }
    }
    engState.dateKey = tk;
    engState.counts = { reelWatch: 0, comment: 0, share: 0, offlineSave: 0 };
    engState.claimedToday = {};
    engState.bonusQueue.dailyCreatorReady = false;
    if (engState.bonusQueue.loginClaimedDate !== tk) engState.bonusQueue.loginReady = true;
    saveEngState();
    return true;
  }

  let pendingXpSync = null;
  let pendingEngDirty = false;
  let v4SyncTimer = null;

  function schedulePendingV4UserWrites() {
    if (v4SyncTimer) return;
    v4SyncTimer = setTimeout(() => {
      v4SyncTimer = null;
      flushPendingV4UserWrites(false);
    }, 1500);
  }

  async function flushPendingV4UserWrites(force = false) {
    const uid = auth.currentUser?.uid;
    if (!uid || (!pendingXpSync && !pendingEngDirty && !force)) return;
    if (v4SyncTimer) { clearTimeout(v4SyncTimer); v4SyncTimer = null; }
    const payload = {};
    if (pendingXpSync) { payload.levelSeasonV2 = pendingXpSync; pendingXpSync = null; }
    if (pendingEngDirty || force) { payload.dailyEngagement = engState; pendingEngDirty = false; }
    if (!Object.keys(payload).length) return;
    try { await setDoc(doc(db, 'users', uid), payload, { merge: true }); } catch (e) {}
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) flushPendingV4UserWrites(false);
  });
  window.addEventListener('pagehide', () => flushPendingV4UserWrites(false));
  window.addEventListener('beforeunload', () => flushPendingV4UserWrites(false));

  async function saveEngState(immediate = false) {
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    try { localStorage.setItem(`vb_daily_eng_${uid}`, JSON.stringify(engState)); } catch (e) {}
    pendingEngDirty = true;
    updateWidgetClaimBadge();
    if (immediate) {
      await flushPendingV4UserWrites(true);
    } else {
      schedulePendingV4UserWrites();
    }
  }

  async function loadEngState(user) {
    if (!user) return;
    const tk = todayLocalKey();
    try {
      const local = JSON.parse(localStorage.getItem(`vb_daily_eng_${user.uid}`) || 'null');
      if (local && typeof local === 'object') engState = { ...engState, ...local };
    } catch (e) {}
    try {
      const d = await window.vbGetOwnUserData(user.uid);
      if (d) {
        if (d.dailyEngagement && typeof d.dailyEngagement === 'object') {
          engState = {
            dateKey: d.dailyEngagement.dateKey || tk,
            counts: { reelWatch: 0, comment: 0, share: 0, offlineSave: 0, ...(d.dailyEngagement.counts || {}) },
            claimedToday: { ...(d.dailyEngagement.claimedToday || {}) },
            pendingClaims: Array.isArray(d.dailyEngagement.pendingClaims) ? d.dailyEngagement.pendingClaims : [],
            bonusQueue: {
              loginReady: false, loginClaimedDate: '', timerReadyCount: 0, dailyCreatorReady: false, dailyCreatorClaimedDate: '',
              ...(d.dailyEngagement.bonusQueue || {})
            }
          };
        }
        if (Array.isArray(d.engagedFeedItems)) {
          d.engagedFeedItems.forEach(k => engagedSet.add(k));
        }
        if (!d.levelSeasonV2 || d.levelSeasonV2.seasonId !== LEVEL_SEASON_ID) {
          const fresh = { seasonId: LEVEL_SEASON_ID, level: 1, points: 0, totalXp: 0, startedAt: Date.now(), updatedAt: Date.now() };
          await setDoc(doc(db, 'users', user.uid), { levelSeasonV2: fresh }, { merge: true }).catch(() => {});
          const uObj = (window.allUsers || []).find(x => (x.uid || x.id) === user.uid);
          if (uObj) uObj.levelSeasonV2 = fresh;
        }
      }
    } catch (e) {}
    if (engState.bonusQueue.loginClaimedDate !== tk) engState.bonusQueue.loginReady = true;
    ensureMidnightRollover();
    // Auto-credit any previously queued Floating Star rewards directly to Wallet (no ad / no claim!)
    const queuedTimerCnt = Math.min(20, Math.max(0, vbToNum(engState.bonusQueue?.timerReadyCount, 0)));
    if (queuedTimerCnt > 0 && !window._vbFlushingTimerQueue) {
      window._vbFlushingTimerQueue = true;
      (async () => {
        try {
          window._vbAdVerifiedCredit = true;
          const ok = typeof window.addGolpoCoins === 'function'
            ? await window.addGolpoCoins(queuedTimerCnt * 50, 'Activity Reward', true)
            : false;
          if (ok !== false) {
            engState.bonusQueue.timerReadyCount = 0;
            await saveEngState(true);
            renderBonusHubUI();
          }
        } finally {
          window._vbAdVerifiedCredit = false;
          window._vbFlushingTimerQueue = false;
        }
      })();
    }
    saveEngState();
    renderExtraTabUI();
    renderBonusHubUI();
  }

  window.vbRecordDailyEngagement = async (cat) => {
    const user = auth.currentUser;
    if (!user || !['reelWatch', 'comment', 'share', 'offlineSave'].includes(cat)) return;
    ensureMidnightRollover();
    engState.counts[cat] = Number(engState.counts[cat] || 0) + 1;
    const xpMap = { reelWatch: 2, comment: 0, share: 5, offlineSave: 5 };
    if (xpMap[cat] > 0) window.vbAwardActivityXp(xpMap[cat]);
    await saveEngState();
    renderExtraTabUI();
  };

  function updateWidgetClaimBadge() {
    const widget = document.getElementById('premium-earning-widget');
    if (!widget) return;
    let badge = document.getElementById('vb-widget-claim-dot');
    if (!badge) {
      badge = document.createElement('span');
      badge.id = 'vb-widget-claim-dot';
      badge.className = 'vb-widget-claim-dot';
      widget.appendChild(badge);
    }
    const readyExtra = DAILY_ENG_TASKS.filter(t => Number(engState.counts[t.cat] || 0) >= t.target && !engState.claimedToday[t.id]).length;
    const readyCount = readyExtra + (engState.pendingClaims?.length || 0) + (engState.bonusQueue?.loginReady ? 1 : 0) + (engState.bonusQueue?.dailyCreatorReady ? 1 : 0);
    badge.textContent = readyCount > 9 ? '9+' : String(readyCount);
    badge.classList.toggle('show', readyCount > 0);
    const dot = document.getElementById('vb-mission-dot');
    if (dot && readyCount > 0) dot.classList.add('show');
  }

  let _vbAdClaimTimer = null;
  window.vbRequestAdClaim = async (payload) => {
    if (!payload || !auth.currentUser) return;
    if (!hasNativeAds()) {
      window.showToast('ℹ️ Ad unavailable right now — crediting earned reward safely.');
      window._vbLastAdVerified = false;
      if (typeof payload.onComplete === 'function') await payload.onComplete();
      window._vbLastAdVerified = true;
      return;
    }
    pendingAdClaim = payload;
    clearTimeout(_vbAdClaimTimer);
    _vbAdClaimTimer = setTimeout(async () => {
      if (pendingAdClaim === payload) {
        pendingAdClaim = null;
        window.showToast('ℹ️ Ad timed out — crediting earned reward safely.');
        window._vbLastAdVerified = false;
        if (typeof payload.onComplete === 'function') await payload.onComplete();
        window._vbLastAdVerified = true;
      }
    }, 20000);
    try {
      window.AndroidAds.showRewarded('vb_claim');
    } catch (e) {
      clearTimeout(_vbAdClaimTimer);
      pendingAdClaim = null;
      window.showToast('ℹ️ Ad failed to open — crediting earned reward safely.');
      window._vbLastAdVerified = false;
      if (typeof payload.onComplete === 'function') await payload.onComplete();
      window._vbLastAdVerified = true;
    }
  };

  async function creditClaimCoins(coins, reason) {
    const user = auth.currentUser;
    if (!user || !coins || coins <= 0) return false;
    window._vbAdVerifiedCredit = true;
    const adMeta = window._vbLastAdVerified === false ? { adVerified: false } : { status: 'Paid' };
    try {
      const ok = typeof window.addGolpoCoins === 'function'
        ? await window.addGolpoCoins(coins, reason, true, adMeta)
        : false;
      window.vbAwardActivityXp(6);
      return ok !== false;
    } finally {
      window._vbAdVerifiedCredit = false;
    }
  }

  // Gate ONLY Missions & Bonus Claims (Daily Login, Daily Creator Bonus) behind Claim + Ad.
  // Floating Star ('Activity Reward') auto-credits directly to Wallet with NO ad & NO claim tap!
  if (typeof window.addGolpoCoins === 'function' && !window._vbV4CoinGateWrapped) {
    window._vbV4CoinGateWrapped = true;
    const origAddCoins = window.addGolpoCoins;
    window.addGolpoCoins = async (amount, reason, bypass = false, meta = {}) => {
      if (!window._vbAdVerifiedCredit && (reason === 'Daily Login' || reason === 'Daily Creator Bonus')) {
        ensureMidnightRollover();
        if (reason === 'Daily Login') {
          if (engState.bonusQueue.loginClaimedDate !== todayLocalKey()) engState.bonusQueue.loginReady = true;
        } else if (reason === 'Daily Creator Bonus') {
          if (engState.bonusQueue.dailyCreatorClaimedDate !== todayLocalKey()) {
            engState.bonusQueue.dailyCreatorReady = true;
            window.showToast('🎁 Daily Post Milestone ready! Open Wallet → Extra to Claim.');
          }
        }
        await saveEngState();
        renderBonusHubUI();
        renderExtraTabUI();
        return false;
      }
      const ok = await origAddCoins(amount, reason, bypass, meta);
      if (reason === 'Activity Reward') renderBonusHubUI();
      return ok;
    };
  }

  const origMilestoneClaim = window.vbClaimCreatorMilestone;
  if (typeof origMilestoneClaim === 'function') {
    window.vbClaimCreatorMilestone = (milestoneId) => {
      window.vbRequestAdClaim({
        kind: 'milestone',
        id: milestoneId,
        onComplete: async () => { await origMilestoneClaim(milestoneId); }
      });
    };
  }

  const origWeeklyClaim = window.vbClaimWeeklyMissionReward;
  if (typeof origWeeklyClaim === 'function') {
    window.vbClaimWeeklyMissionReward = () => {
      window.vbRequestAdClaim({
        kind: 'weekly',
        id: 'weekly_3000',
        onComplete: async () => {
          window._vbAdVerifiedCredit = true;
          try { await origWeeklyClaim(); } finally { window._vbAdVerifiedCredit = false; }
          renderBonusHubUI();
        }
      });
    };
  }

  window.vbClaimDailyEngTask = (taskId) => {
    const def = DAILY_ENG_TASKS.find(x => x.id === taskId);
    if (!def) return;
    ensureMidnightRollover();
    if (engState.claimedToday[taskId]) return;
    if (Number(engState.counts[def.cat] || 0) < def.target) return;
    window.vbRequestAdClaim({
      kind: 'daily_eng',
      id: taskId,
      onComplete: async () => {
        const ok = await creditClaimCoins(def.coins, `Daily Extra: ${def.title}`);
        if (ok) {
          engState.claimedToday[taskId] = true;
          await saveEngState(true);
          renderExtraTabUI();
        }
      }
    });
  };

  window.vbClaimCarryoverReward = (uidKey) => {
    const idx = (engState.pendingClaims || []).findIndex(x => x.uidKey === uidKey);
    if (idx < 0) return;
    const item = engState.pendingClaims[idx];
    window.vbRequestAdClaim({
      kind: 'carryover',
      id: uidKey,
      onComplete: async () => {
        const ok = await creditClaimCoins(item.coins, `Saved Reward: ${item.title}`);
        if (ok) {
          engState.pendingClaims = engState.pendingClaims.filter(x => x.uidKey !== uidKey);
          await saveEngState(true);
          renderExtraTabUI();
        }
      }
    });
  };

  window.vbClaimBonusItem = (bonusType) => {
    const tk = todayLocalKey();
    if (bonusType === 'login' && engState.bonusQueue.loginReady) {
      window.vbRequestAdClaim({
        kind: 'bonus_login',
        onComplete: async () => {
          const ok = await creditClaimCoins(10, 'Daily Login Bonus');
          if (ok) {
            engState.bonusQueue.loginReady = false;
            engState.bonusQueue.loginClaimedDate = tk;
            await saveEngState(true);
            renderBonusHubUI();
          }
        }
      });
    } else if (bonusType === 'timer' && Number(engState.bonusQueue.timerReadyCount || 0) > 0) {
      const cnt = Math.min(20, vbToNum(engState.bonusQueue.timerReadyCount, 0));
      (async () => {
        window._vbAdVerifiedCredit = true;
        try {
          const ok = await window.addGolpoCoins(cnt * 50, 'Activity Reward', true);
          if (ok !== false) {
            engState.bonusQueue.timerReadyCount = 0;
            await saveEngState(true);
            renderBonusHubUI();
          }
        } finally {
          window._vbAdVerifiedCredit = false;
        }
      })();
    } else if (bonusType === 'daily_creator' && engState.bonusQueue.dailyCreatorReady) {
      window.vbRequestAdClaim({
        kind: 'bonus_daily_creator',
        onComplete: async () => {
          const ok = await creditClaimCoins(100, 'Daily Post Milestone Bonus');
          if (ok) {
            engState.bonusQueue.dailyCreatorReady = false;
            engState.bonusQueue.dailyCreatorClaimedDate = tk;
            await saveEngState(true);
            renderBonusHubUI();
            renderExtraTabUI();
          }
        }
      });
    } else if (bonusType === 'monthly_verify') {
      const me = (window.allUsers || []).find(u => (u.uid || u.id) === auth.currentUser?.uid);
      const st = me?.verificationStatus || 'none';
      if (st !== 'white' && st !== 'blue') {
        if (typeof window.openVerificationModal === 'function') window.openVerificationModal();
        return;
      }
      const mKey = `${new Date().getFullYear()}-${new Date().getMonth() + 1}`;
      if (me?.lastVerificationRewardMonth === mKey) return window.showToast('Monthly bonus already claimed.');
      const amt = st === 'blue' ? 50000 : 10000;
      window.vbRequestAdClaim({
        kind: 'monthly_verify',
        onComplete: async () => {
          await updateDoc(doc(db, 'users', auth.currentUser.uid), { lastVerificationRewardMonth: mKey });
          if (me) me.lastVerificationRewardMonth = mKey;
          await creditClaimCoins(amt, `${st.toUpperCase()} Monthly Bonus`);
          renderBonusHubUI();
        }
      });
    }
  };

  /* =========================================================
     6. RENDER BONUS TAB (5 BONUSES) & EXTRA TAB (DAILY REWARDS)
     ========================================================= */
  function renderBonusHubUI() {
    const host = document.getElementById('vb-bonus-hub-list');
    if (!host) return;
    const tk = todayLocalKey();
    const me = (window.allUsers || []).find(u => (u.uid || u.id) === auth.currentUser?.uid) || {};
    const vStatus = me.verificationStatus || 'none';
    const mKey = `${new Date().getFullYear()}-${new Date().getMonth() + 1}`;
    const vClaimed = me.lastVerificationRewardMonth === mKey;
    const dailyStats = typeof window.vbGetDailyCoinStats === 'function'
      ? window.vbGetDailyCoinStats()
      : { daily: 0, limit: 1000, reachedMax: false };
    const loginClaimed = engState.bonusQueue?.loginClaimedDate === tk;
    const dcClaimed = engState.bonusQueue?.dailyCreatorClaimedDate === tk;

    host.innerHTML = `
      <div class="vb-bonus-card ${engState.bonusQueue?.loginReady ? 'is-ready' : ''}">
        <div class="vb-bonus-top">
          <div class="vb-bonus-ico" style="background:#fffbeb;color:#d97706;"><i class="fa-solid fa-sun"></i></div>
          <div class="vb-bonus-info"><div class="vb-bonus-title">1. Daily Login Bonus</div><div class="vb-bonus-sub">Daily check-in reward</div></div>
          <div class="vb-bonus-reward">+10 🪙</div>
        </div>
        ${loginClaimed
          ? `<button class="vb-claim-ad-btn claimed" disabled><i class="fa-solid fa-check"></i> Claimed Today</button>`
          : `<button class="vb-claim-ad-btn ready" onclick="window.vbClaimBonusItem('login')"><i class="fa-solid fa-film"></i> Watch Ad &amp; Claim +10</button>`}
      </div>

      <div class="vb-bonus-card ${dailyStats.reachedMax ? '' : 'is-ready'}">
        <div class="vb-bonus-top">
          <div class="vb-bonus-ico" style="background:#ecfdf5;color:#059669;"><i class="fa-solid fa-star"></i></div>
          <div class="vb-bonus-info"><div class="vb-bonus-title">2. Floating Star Activity Reward</div><div class="vb-bonus-sub">Auto-saves to Wallet every 2 min • No ad required (${dailyStats.daily.toLocaleString()}/${dailyStats.limit.toLocaleString()} today)</div></div>
          <div class="vb-bonus-reward">+50 🪙</div>
        </div>
        <button class="vb-claim-ad-btn claimed" disabled><i class="fa-solid fa-circle-check"></i> ${dailyStats.reachedMax ? 'Daily Limit Reached (1,000/1,000)' : 'Auto-Saving Directly to Wallet'}</button>
      </div>

      <div class="vb-bonus-card ${engState.bonusQueue?.dailyCreatorReady ? 'is-ready' : ''}">
        <div class="vb-bonus-top">
          <div class="vb-bonus-ico" style="background:#fdf2f8;color:#db2777;"><i class="fa-solid fa-sparkles"></i></div>
          <div class="vb-bonus-info"><div class="vb-bonus-title">3. Daily Creator Bonus</div><div class="vb-bonus-sub">1 Post + 1 Reel + 1 Story</div></div>
          <div class="vb-bonus-reward">+100 🪙</div>
        </div>
        ${dcClaimed
          ? `<button class="vb-claim-ad-btn claimed" disabled><i class="fa-solid fa-check"></i> Claimed Today</button>`
          : engState.bonusQueue?.dailyCreatorReady
            ? `<button class="vb-claim-ad-btn ready" onclick="window.vbClaimBonusItem('daily_creator')"><i class="fa-solid fa-film"></i> Watch Ad &amp; Claim +100</button>`
            : `<button class="vb-claim-ad-btn locked" disabled>Complete Today's Uploads</button>`}
      </div>

      <div class="vb-bonus-card ${window._vbWeeklyMissionReady ? 'is-ready' : ''}">
        <div class="vb-bonus-top">
          <div class="vb-bonus-ico" style="background:#eff6ff;color:#2563eb;"><i class="fa-solid fa-trophy"></i></div>
          <div class="vb-bonus-info"><div class="vb-bonus-title">4. Weekly Challenge Bonus</div><div class="vb-bonus-sub">7 Stories + 3 Posts + 2 Reels</div></div>
          <div class="vb-bonus-reward">+3,000 🪙</div>
        </div>
        <button class="vb-claim-ad-btn ${window._vbWeeklyMissionReady ? 'ready' : 'locked'}" onclick="window.switchUwTab('tasks')"><i class="fa-solid fa-arrow-right"></i> ${window._vbWeeklyMissionReady ? 'Claim in Tasks' : 'View Weekly Progress'}</button>
      </div>

      <div class="vb-bonus-card ${((vStatus === 'white' || vStatus === 'blue') && !vClaimed) ? 'is-ready' : ''}">
        <div class="vb-bonus-top">
          <div class="vb-bonus-ico" style="background:#ecfdf5;color:#059669;"><i class="fa-solid fa-certificate"></i></div>
          <div class="vb-bonus-info"><div class="vb-bonus-title">5. Monthly Verified Bonus</div><div class="vb-bonus-sub">White: 10K 🪙 • Blue: 50K 🪙 / month</div></div>
          <div class="vb-bonus-reward">${vStatus === 'blue' ? '50K 🪙' : '10K 🪙'}</div>
        </div>
        ${(vStatus === 'white' || vStatus === 'blue')
          ? (vClaimed
              ? `<button class="vb-claim-ad-btn claimed" disabled><i class="fa-solid fa-check"></i> Claimed This Month</button>`
              : `<button class="vb-claim-ad-btn ready" onclick="window.vbClaimBonusItem('monthly_verify')"><i class="fa-solid fa-film"></i> Watch Ad &amp; Claim Monthly</button>`)
          : `<button class="vb-claim-ad-btn ready" onclick="window.openVerificationModal()"><i class="fa-solid fa-certificate"></i> Apply for Verification</button>`}
      </div>`;
  }

  function renderExtraTabUI() {
    ensureMidnightRollover();
    const cBox = document.getElementById('vb-daily-carryover-box');
    if (cBox) {
      if (engState.pendingClaims && engState.pendingClaims.length > 0) {
        cBox.className = 'vb-carryover-box';
        cBox.innerHTML = `
          <div class="vb-carryover-title"><i class="fa-solid fa-shield-halved"></i> Unclaimed Rewards (Saved)</div>
          ${engState.pendingClaims.map(p => `
            <div class="vb-carryover-row">
              <div><b style="font-size:12.5px;">${esc(p.title)}</b><div style="font-size:10.5px;color:#7d715c;">+${p.coins} 🪙 • Saved</div></div>
              <button type="button" class="vb-cm-claim-btn ready" onclick="window.vbClaimCarryoverReward('${esc(p.uidKey)}')"><i class="fa-solid fa-film"></i> Claim</button>
            </div>`).join('')}`;
      } else {
        cBox.className = 'hidden';
        cBox.innerHTML = '';
      }
    }

    const list = document.getElementById('vb-daily-engagement-list');
    if (list) {
      list.innerHTML = DAILY_ENG_TASKS.map(t => {
        const raw = Number(engState.counts?.[t.cat] || 0);
        const cur = Math.min(raw, t.target);
        const pct = Math.min(100, Math.round((cur / t.target) * 100));
        const claimed = !!engState.claimedToday?.[t.id];
        const ready = !claimed && raw >= t.target;
        const cls = claimed ? 'is-claimed' : (ready ? 'is-ready' : '');
        const btn = claimed
          ? `<button type="button" class="vb-cm-claim-btn claimed" disabled><i class="fa-solid fa-check"></i> Claimed</button>`
          : ready
            ? `<button type="button" class="vb-cm-claim-btn ready" onclick="window.vbClaimDailyEngTask('${t.id}')"><i class="fa-solid fa-film"></i> Claim +${t.coins}</button>`
            : `<button type="button" class="vb-cm-claim-btn in-progress" disabled>${cur}/${t.target}</button>`;
        return `
          <div class="vb-cm-item ${cls}">
            <div class="vb-cm-item-top">
              <div class="vb-cm-ico reel"><i class="fa-solid ${t.icon}"></i></div>
              <div class="vb-cm-info">
                <div class="vb-cm-name">${t.title}</div>
                <div class="vb-cm-prog-text">${cur} / ${t.target} ${t.unit}</div>
              </div>
              <div class="vb-cm-reward"><div class="rs">+${t.coins}</div><div class="cn">Coins</div></div>
            </div>
            <div class="vb-cm-bar"><div class="vb-cm-fill" style="width:${pct}%"></div></div>
            <div class="vb-cm-foot"><span class="vb-cm-countdown" style="color:#7d715c;">${claimed ? 'Completed' : (ready ? 'Ready to claim' : `${t.target - cur} left`)}</span>${btn}</div>
          </div>`;
      }).join('');
    }

    const claimWrap = document.getElementById('vb-daily-bonus-claim-wrap');
    if (claimWrap) {
      const tk = todayLocalKey();
      if (engState.bonusQueue?.dailyCreatorClaimedDate === tk) {
        claimWrap.innerHTML = `<button type="button" class="vb-claim-ad-btn claimed" disabled><i class="fa-solid fa-check"></i> Claimed +100 🪙</button>`;
      } else if (engState.bonusQueue?.dailyCreatorReady) {
        claimWrap.innerHTML = `<button type="button" class="vb-claim-ad-btn ready" onclick="window.vbClaimBonusItem('daily_creator')"><i class="fa-solid fa-film"></i> Watch Ad &amp; Claim +100 🪙</button>`;
      } else {
        claimWrap.innerHTML = '';
      }
    }
    const postRow = document.getElementById('vb-extra-post-limit-row');
    if (postRow && currentUser) {
      const todayStr = new Date().toDateString();
      let cnt = 0;
      (window.allPosts || allPosts || []).forEach(p => {
        if (p.uid === currentUser.uid && p.timestamp) {
          const ps = p.timestamp.toMillis ? new Date(p.timestamp.toMillis()).toDateString() : new Date(p.timestamp).toDateString();
          if (ps === todayStr) cnt++;
        }
      });
      const lim = 3 + (window.vbExtraPostsToday || 0);
      postRow.innerHTML = `<span>Today's Posts: <b>${cnt}/${lim}</b></span><button type="button" class="vb-cm-claim-btn ready" style="padding:6px 11px;font-size:11px;" onclick="window.vbPromptExtraPostAd()"><i class="fa-solid fa-plus"></i> +1 Post</button>`;
    }
  }

  function startMidnightCountdown() {
    if (midnightTimer) clearInterval(midnightTimer);
    midnightTimer = setInterval(() => {
      if (ensureMidnightRollover()) {
        renderExtraTabUI();
        renderBonusHubUI();
      }
      const el = document.getElementById('vb-eng-reset-timer');
      if (!el) return;
      const now = new Date();
      const nextMid = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0);
      const sec = Math.max(0, Math.floor((nextMid.getTime() - now.getTime()) / 1000));
      const h = String(Math.floor(sec / 3600)).padStart(2, '0');
      const m = String(Math.floor((sec % 3600) / 60)).padStart(2, '0');
      const s = String(sec % 60).padStart(2, '0');
      el.textContent = `${h}:${m}:${s}`;
    }, 1000);
  }

  /* =========================================================
     7. COMPACT 4-TAB WALLET NAVIGATION & CLEAN AD CALLBACKS
     ========================================================= */
  window.switchUwTab = (tabName) => {
    const target = (tabName === 'history') ? 'dash' : tabName;
    document.querySelectorAll('.uw-pill, #pill-about').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.uw-tab-content').forEach(c => c.classList.remove('active'));
    document.getElementById(`pill-${target}`)?.classList.add('active');
    document.getElementById(`uw-tab-${target}`)?.classList.add('active');
    const wb = document.getElementById('uw-withdraw-box');
    if (wb) wb.style.display = (target === 'dash') ? 'block' : 'none';

    if (target === 'dash') {
      if (typeof window.loadHistory === 'function') window.loadHistory();
      if (typeof window.vbRenderLiveWithdrawalTracking === 'function') window.vbRenderLiveWithdrawalTracking();
      if (tabName === 'history') {
        setTimeout(() => document.getElementById('vb-wallet-history-section')?.scrollIntoView({ behavior: 'smooth' }), 180);
      }
    } else if (target === 'tasks') {
      if (typeof window.vbLoadCreatorMilestones === 'function') window.vbLoadCreatorMilestones();
      if (typeof window.vbLoadWeeklyMission === 'function') window.vbLoadWeeklyMission();
    } else if (target === 'bonus') {
      renderBonusHubUI();
    } else if (target === 'extra') {
      renderExtraTabUI();
    }
  };

  window.openWeeklyMissionShortcut = () => {
    if (typeof window.openUltraWallet === 'function') {
      window.openUltraWallet();
      window.switchUwTab('extra');
    }
  };

  const prevOnUnityAdResult = window.onUnityAdResult;
  window.onUnityAdResult = async (adType, reason, status) => {
    if (adType === 'rewarded' && reason === 'vb_claim') {
      clearTimeout(_vbAdClaimTimer);
      const job = pendingAdClaim;
      pendingAdClaim = null;
      if (!job) return;
      if (status === 'completed' && typeof job.onComplete === 'function') {
        window._vbLastAdVerified = true;
        await job.onComplete();
      } else if (status === 'skipped') {
        window.showToast('Watch the full ad to claim your reward.');
      } else if (typeof job.onComplete === 'function') {
        window.showToast('ℹ️ Ad unavailable right now — crediting earned reward safely.');
        window._vbLastAdVerified = false;
        await job.onComplete();
        window._vbLastAdVerified = true;
      }
      return;
    }
    if (adType === 'rewarded' && status !== 'completed' && status !== 'skipped') {
      return;
    }
    if (typeof prevOnUnityAdResult === 'function') {
      return prevOnUnityAdResult(adType, reason, status);
    }
  };

  /* =========================================================
     8. HOOK LIKES, COMMENTS, SHARES & OFFLINE SAVES
     ========================================================= */
  if (typeof window.togglePostLike === 'function') {
    const _orig = window.togglePostLike;
    window.togglePostLike = async (postId, ownerUid, isCurrentlyLiked) => {
      const res = await _orig(postId, ownerUid, isCurrentlyLiked);
      if (res === true) markEngagedForever('post', postId);
      return res;
    };
  }
  if (typeof window.toggleReelLike === 'function') {
    const _orig = window.toggleReelLike;
    window.toggleReelLike = (reelId, btn) => {
      const rObj = (window.allReelsGlobal || []).find(x => x.id === reelId);
      const wasLiked = rObj
        ? (Array.isArray(rObj.likes) && rObj.likes.includes(auth.currentUser?.uid))
        : !!btn?.querySelector?.('i')?.classList?.contains('fa-solid');
      _orig(reelId, btn);
      if (!wasLiked) markEngagedForever('reel', reelId);
    };
  }
  if (typeof window.vbSubmitPostComment === 'function') {
    const _orig = window.vbSubmitPostComment;
    window.vbSubmitPostComment = async () => {
      const inp = document.getElementById('new-comment-text');
      const hasTxt = !!inp?.value?.trim();
      const pid = document.querySelector('#comments-modal')?.dataset?.postId;
      await _orig();
      if (hasTxt) {
        if (pid) markEngagedForever('post', pid);
        window.vbRecordDailyEngagement('comment');
      }
    };
  }
  if (typeof window.vbSubmitReelComment === 'function') {
    const _orig = window.vbSubmitReelComment;
    window.vbSubmitReelComment = async () => {
      const inp = document.getElementById('new-reel-comment-text');
      const hasTxt = !!inp?.value?.trim();
      const rid = window.currentReelId;
      await _orig();
      if (hasTxt) {
        if (rid) markEngagedForever('reel', rid);
        window.vbRecordDailyEngagement('comment');
      }
    };
    window.postReelComment = window.vbSubmitReelComment;
  }
  if (typeof window.sendSharedPost === 'function') {
    const _orig = window.sendSharedPost;
    window.sendSharedPost = async (tUid) => {
      await _orig(tUid);
      window.vbRecordDailyEngagement('share');
    };
  }
  if (typeof window.vbShareLink === 'function') {
    const _orig = window.vbShareLink;
    window.vbShareLink = async (title, text) => {
      await _orig(title, text);
      window.vbRecordDailyEngagement('share');
    };
  }
  if (window.vbOffline && typeof window.vbOffline.saveVideo === 'function') {
    const _origSave = window.vbOffline.saveVideo.bind(window.vbOffline);
    window.vbOffline.saveVideo = async (meta) => {
      const mType = meta?.mediaType || 'reel';
      const mId = meta?.mediaId;
      const hadBefore = (mId && window.vbOffline.isSaved) ? window.vbOffline.isSaved(mType, mId) : false;
      await _origSave(meta);
      const hasNow = (mId && window.vbOffline.isSaved) ? window.vbOffline.isSaved(mType, mId) : false;
      if (!hadBefore && hasNow) window.vbRecordDailyEngagement('offlineSave');
    };
  }

  onAuthStateChanged(auth, (user) => {
    if (user) {
      loadFeedPrefs(user.uid);
      loadEngState(user);
      startMidnightCountdown();
      setTimeout(() => {
        myLevelV4 = window.vbGetUserLevelInfo(user.uid).level;
        window.vbRenderProfileLevelUI();
      }, 1000);
    } else {
      engagedSet = new Set();
      seenSet = new Set();
      if (midnightTimer) { clearInterval(midnightTimer); midnightTimer = null; }
    }
  });
})();
// =========================================================================
// VIBELY V4.1 CONSOLIDATED FINAL LAYER
// 1. In-App 0% -> 100% APK Self-Updater (AndroidUpdater Bridge + Browser Fallback)
// 2. Unified Withdraw & KYC Flow (15-Day Streak OR 20 Ads + Auto-Filled Form)
// =========================================================================
(function initVibelyV41ForceUpdateAndWithdrawFix() {
  // ===== FUTURE APK UPDATE CONTROL (ভবিষ্যতে নতুন APK দিলে শুধু এই ৩টি লাইন বদলাবেন) =====
  const REQUIRED_APK_TAG = 'VibelyAPK/1.01';        // ভবিষ্যতে V1.02 বাধ্যতামূলক করলে লিখুন: 'VibelyAPK/1.02'
  const REQUIRED_APK_VERSION = 'V1.01';             // ডিসপ্লে ভার্সন নাম (যেমন: 'V1.02')
  const APK_DOWNLOAD_URL = 'https://github.com/ffgaming7866686-commits/Insta-Story-/releases/download/V1.01/Vibely.apk';

  /* =========================================================
     PART 1: IN-APP 0% -> 100% SELF-UPDATER + FORCE UPDATE LOCK
     ========================================================= */
  const hasNativeUpdater = () =>
    !!(window.AndroidUpdater && typeof window.AndroidUpdater.downloadAndInstall === 'function');

  const isNewApk =
    (navigator.userAgent || '').indexOf(REQUIRED_APK_TAG) !== -1 ||
    (location.search || '').indexOf('vb_apk=101') !== -1 ||
    (location.search || '').indexOf('vb_apk=102') !== -1;

  let isApkDownloading = false;

  // Live 0% -> 100% progress callback invoked by Sketchware Pro's ApkUpdaterBridge
  window.onApkUpdateProgress = (pct, status) => {
    const safePct = Math.max(0, Math.min(100, parseInt(pct, 10) || 0));
    const progWrap = document.getElementById('vb-fu-prog-wrap');
    const progFill = document.getElementById('vb-fu-prog-fill');
    const progPct = document.getElementById('vb-fu-prog-pct');
    const progStatus = document.getElementById('vb-fu-prog-status');
    const dlBtn = document.getElementById('vb-fu-download-btn');

    if (progWrap) progWrap.style.display = 'block';
    if (progFill) {
      progFill.style.width = safePct + '%';
      progFill.classList.toggle('is-done', status === 'installing' || safePct >= 100);
      progFill.classList.toggle('is-error', status === 'failed');
    }
    if (progPct) progPct.textContent = safePct + '%';

    if (status === 'downloading') {
      isApkDownloading = true;
      if (progStatus) progStatus.textContent = 'Downloading update inside app...';
      if (dlBtn) {
        dlBtn.style.pointerEvents = 'none';
        dlBtn.style.opacity = '0.88';
        dlBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Downloading... ${safePct}%`;
      }
    } else if (status === 'installing') {
      isApkDownloading = false;
      if (progStatus) progStatus.textContent = 'Download complete! Tap "Update / Install" on the popup.';
      if (dlBtn) {
        dlBtn.style.pointerEvents = 'auto';
        dlBtn.style.opacity = '1';
        dlBtn.innerHTML = '<i class="fa-solid fa-circle-check"></i> Opening Installer (100%)';
      }
    } else if (status === 'permission_needed') {
      isApkDownloading = false;
      if (progStatus) progStatus.textContent = 'Enable "Allow from this source", then come back & tap Update Now.';
      if (dlBtn) {
        dlBtn.style.pointerEvents = 'auto';
        dlBtn.style.opacity = '1';
        dlBtn.innerHTML = '<i class="fa-solid fa-download"></i> Update Now';
      }
    } else if (status === 'failed') {
      isApkDownloading = false;
      if (progStatus) progStatus.textContent = 'Download failed. Check internet & try again.';
      if (dlBtn) {
        dlBtn.style.pointerEvents = 'auto';
        dlBtn.style.opacity = '1';
        dlBtn.innerHTML = '<i class="fa-solid fa-rotate-right"></i> Retry Update';
      }
    }
  };

  window.vbStartInAppApkUpdate = (customUrl) => {
    const url = customUrl || APK_DOWNLOAD_URL;
    if (isApkDownloading) return;
    if (hasNativeUpdater()) {
      window.onApkUpdateProgress(2, 'downloading');
      try {
        window.AndroidUpdater.downloadAndInstall(url);
      } catch (e) {
        window.onApkUpdateProgress(0, 'failed');
        try { window.location.href = url; } catch (err) {}
      }
    } else {
      try { window.location.href = url; } catch (e) {}
    }
  };

  function renderForceUpdateScreen() {
    if (!document.body || document.getElementById('vb-force-update-screen')) return;
    if (typeof window.vbStopAllMedia === 'function') window.vbStopAllMedia(null);

    const sp = document.getElementById('splash-screen');
    if (sp) sp.style.display = 'none';

    if (!document.getElementById('vb-force-update-style')) {
      const style = document.createElement('style');
      style.id = 'vb-force-update-style';
      style.textContent = `
        #vb-force-update-screen{
          position:fixed;inset:0;width:100vw;height:100dvh;z-index:2147483647;
          background:radial-gradient(circle at 50% 25%,#2d210b 0%,#140f07 58%,#080603 100%);
          display:flex;align-items:center;justify-content:center;padding:22px;text-align:center;
          font-family:'Poppins',sans-serif;overscroll-behavior:none;touch-action:none;
        }
        .vb-fu-card{
          width:100%;max-width:355px;padding:30px 22px 24px;border-radius:26px;
          background:linear-gradient(180deg,rgba(38,28,12,.97) 0%,rgba(16,12,6,.99) 100%);
          border:1.5px solid rgba(246,220,122,.52);
          box-shadow:0 24px 64px rgba(0,0,0,.75),0 0 36px rgba(212,175,55,.22);
        }
        .vb-fu-icon{
          width:74px;height:74px;margin:0 auto 18px;border-radius:50%;
          background:linear-gradient(145deg,#2c200b,#110c05);
          border:1.5px solid rgba(246,220,122,.68);
          display:flex;align-items:center;justify-content:center;
          color:#f6dc7a;font-size:30px;box-shadow:inset 0 0 18px rgba(212,175,55,.25);
        }
        .vb-fu-badge{
          display:inline-block;padding:4px 12px;border-radius:999px;margin-bottom:10px;
          background:rgba(212,175,55,.16);border:1px solid rgba(246,220,122,.42);
          color:#f7df85;font-size:10.5px;font-weight:700;letter-spacing:.7px;
        }
        .vb-fu-title{font-size:21px;font-weight:800;color:#fff4cc;margin-bottom:8px;}
        .vb-fu-desc{font-size:13px;color:#e5d8b8;line-height:1.6;margin-bottom:14px;}
        .vb-fu-note{
          font-size:11.5px;color:#f6dc7a;line-height:1.5;margin-bottom:16px;
          background:rgba(246,220,122,.08);border:1px dashed rgba(246,220,122,.35);
          border-radius:12px;padding:9px 11px;
        }
        .vb-fu-prog-wrap{
          display:none;margin-bottom:15px;padding:11px 12px;border-radius:14px;
          background:rgba(255,255,255,.06);border:1px solid rgba(246,220,122,.32);
          text-align:left;
        }
        .vb-fu-prog-head{
          display:flex;align-items:center;justify-content:space-between;gap:8px;
          font-size:11.5px;font-weight:700;color:#f8e391;margin-bottom:7px;
        }
        .vb-fu-prog-track{
          width:100%;height:9px;border-radius:999px;overflow:hidden;
          background:rgba(255,255,255,.12);
        }
        .vb-fu-prog-fill{
          height:100%;width:0%;border-radius:999px;
          background:linear-gradient(90deg,#a67c00,#d4af37,#f7df85);
          transition:width .25s ease;
        }
        .vb-fu-prog-fill.is-done{background:linear-gradient(90deg,#059669,#10b981,#34d399);}
        .vb-fu-prog-fill.is-error{background:#ef4444;}
        .vb-fu-btn{
          display:flex;align-items:center;justify-content:center;gap:8px;
          width:100%;padding:14px 16px;border-radius:14px;border:none;text-decoration:none;
          background:linear-gradient(125deg,#a67c00 0%,#d4af37 48%,#f7df85 70%,#b8860b 100%);
          color:#1f1606;font-size:14.5px;font-weight:800;cursor:pointer;
          box-shadow:0 10px 26px rgba(184,134,11,.38);
        }
        .vb-fu-btn:active{transform:scale(.97);}
        .vb-fu-copy{
          margin-top:10px;width:100%;padding:10px 14px;border-radius:12px;
          border:1px solid rgba(246,220,122,.34);background:rgba(255,255,255,.05);
          color:#d9c27d;font-size:12px;font-weight:600;cursor:pointer;
        }
      `;
      document.head.appendChild(style);
    }

    const nativeCapable = hasNativeUpdater();
    const wrap = document.createElement('div');
    wrap.id = 'vb-force-update-screen';
    wrap.setAttribute('role', 'alertdialog');
    wrap.setAttribute('aria-modal', 'true');
    wrap.innerHTML = `
      <div class="vb-fu-card">
        <div class="vb-fu-icon"><i class="fa-solid fa-cloud-arrow-down"></i></div>
        <div class="vb-fu-badge">NEW VERSION ${REQUIRED_APK_VERSION} AVAILABLE</div>
        <div class="vb-fu-title">Update Required</div>
        <div class="vb-fu-desc">
          This old version of Vibely is no longer supported. ${nativeCapable ? 'Tap Update Now to download and install directly inside the app.' : 'Please download and install the latest version to continue using the app.'}
        </div>
        <div class="vb-fu-note">
          <i class="fa-solid fa-shield-halved"></i>
          Your account, posts &amp; coins are safe. Once installation finishes, simply reopen Vibely.
        </div>
        <div id="vb-fu-prog-wrap" class="vb-fu-prog-wrap">
          <div class="vb-fu-prog-head">
            <span id="vb-fu-prog-status">Preparing download...</span>
            <span id="vb-fu-prog-pct">0%</span>
          </div>
          <div class="vb-fu-prog-track"><div id="vb-fu-prog-fill" class="vb-fu-prog-fill"></div></div>
        </div>
        <button type="button" id="vb-fu-download-btn" class="vb-fu-btn">
          <i class="fa-solid fa-download"></i> ${nativeCapable ? 'Update Now (In-App)' : 'Update Now (Download APK)'}
        </button>
        <button type="button" id="vb-fu-copy-btn" class="vb-fu-copy">
          <i class="fa-regular fa-copy"></i> Copy Download Link
        </button>
      </div>
    `;
    document.body.appendChild(wrap);

    const dlBtn = document.getElementById('vb-fu-download-btn');
    if (dlBtn) {
      dlBtn.addEventListener('click', (e) => {
        e.preventDefault();
        window.vbStartInAppApkUpdate(APK_DOWNLOAD_URL);
      });
    }
    const copyBtn = document.getElementById('vb-fu-copy-btn');
    if (copyBtn) {
      copyBtn.addEventListener('click', () => {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(APK_DOWNLOAD_URL).then(() => {
            copyBtn.innerHTML = '<i class="fa-solid fa-check"></i> Link Copied! Paste in Chrome';
          }).catch(() => {});
        } else {
          copyBtn.textContent = APK_DOWNLOAD_URL;
        }
      });
    }
  }

  if (!isNewApk) {
    if (document.body) {
      renderForceUpdateScreen();
      new MutationObserver(() => {
        if (!document.getElementById('vb-force-update-screen')) renderForceUpdateScreen();
      }).observe(document.body, { childList: true });
    } else {
      window.addEventListener('DOMContentLoaded', () => {
        renderForceUpdateScreen();
        new MutationObserver(() => {
          if (!document.getElementById('vb-force-update-screen')) renderForceUpdateScreen();
        }).observe(document.body, { childList: true });
      });
    }
    return;
  }

  /* =========================================================
     PART 2: UNIFIED WITHDRAW & KYC FLOW
     - 20 Ads Unlock auto-fills Level Limit, Amount, Hint & 10% Fee
     - Bottom "Withdraw via UPI" button guides straight to 20-Ad Unlock
       when 15-Day Story Streak is incomplete
     ========================================================= */
  const REQUIRED_STREAK = 15;
  const ADS_TARGET = 20;

  function readWithdrawAdsState(uid) {
    if (window._vbWithdrawAdState && typeof window._vbWithdrawAdState === 'object') {
      const c = Math.min(ADS_TARGET, Number(window._vbWithdrawAdState.count || 0));
      return { count: c, unlocked: !!window._vbWithdrawAdState.unlocked || c >= ADS_TARGET };
    }
    let count = 0, unlocked = false;
    if (uid) {
      try {
        const parsed = JSON.parse(localStorage.getItem(`vb_wd_ads_${uid}`) || 'null');
        if (parsed) {
          count = Math.min(ADS_TARGET, Number(parsed.count || 0));
          unlocked = !!parsed.unlocked || count >= ADS_TARGET;
        }
      } catch (e) {}
    }
    const altBox = document.getElementById('vb-unity-withdraw-alt');
    if (!unlocked && altBox && altBox.textContent.indexOf('1 Withdraw Ready') !== -1) {
      unlocked = true;
      count = ADS_TARGET;
    }
    return { count, unlocked };
  }

  async function openPreparedKycModal(user, bypassStreak) {
    const lvl = typeof window.vbGetUserLevelInfo === 'function'
      ? window.vbGetUserLevelInfo(user.uid)
      : { level: 1, name: 'Starter', icon: 'fa-seedling', minWithdraw: 5, maxWithdraw: 100, limitLabel: 'Up to ₹100' };

    const uSnap = await getDoc(doc(db, 'users', user.uid));
    const coins = uSnap.exists() ? Number(uSnap.data()?.walletBalance || 0) : 0;
    if (typeof window.vbSyncWalletBalance === 'function') window.vbSyncWalletBalance(coins);
    const availINR = Math.floor((coins / 100) * 100) / 100;

    if (availINR < lvl.minWithdraw) {
      window.showToast(`Level ${lvl.level} minimum withdrawal is ₹${lvl.minWithdraw}. Available: ₹${availINR.toFixed(2)}.`);
      return;
    }

    const activeSnap = await getDocs(query(collection(db, 'withdraw_requests'), where('uid', '==', user.uid)));
    const hasUnpaid = activeSnap.docs.some(d => ['Pending', 'Processing', 'In Progress'].includes(d.data()?.status || 'Pending'));
    if (hasUnpaid) {
      window.showToast('You already have an active withdrawal. Please wait until it is Paid.');
      document.getElementById('vb-live-withdraw-tracker')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    const maxAllowed = lvl.maxWithdraw === Infinity ? availINR : Math.min(availINR, lvl.maxWithdraw);
    const pill = document.getElementById('vb-withdraw-limit-pill');
    const amtInput = document.getElementById('withdraw-amount');
    const hint = document.getElementById('vb-withdraw-amount-hint');

    if (pill) {
      const modeTag = bypassStreak ? ' • <b>20 Ads Unlocked ✓</b>' : '';
      pill.innerHTML = `<i class="fa-solid ${lvl.icon}"></i> <b>Level ${lvl.level} (${lvl.name})</b> • Limit: <b>${lvl.limitLabel}</b>${modeTag}<br>Available: <b>₹${availINR.toFixed(2)}</b> (${coins.toLocaleString()} Coins)`;
    }
    if (amtInput) {
      amtInput.min = String(lvl.minWithdraw);
      amtInput.max = String(Math.floor(maxAllowed));
      amtInput.value = String(Math.floor(maxAllowed));
    }
    if (hint) {
      hint.textContent = lvl.maxWithdraw === Infinity
        ? `Enter ₹${lvl.minWithdraw} or more (up to ₹${Math.floor(availINR)} available).`
        : `Enter between ₹${lvl.minWithdraw} and ₹${Math.floor(maxAllowed)} (Level ${lvl.level} limit).`;
    }

    window.vbBypassStreakForWithdraw = !!bypassStreak;
    if (typeof window.vbUpdateWithdrawFeePreview === 'function') window.vbUpdateWithdrawFeePreview();
    document.getElementById('withdraw-kyc-modal')?.classList.remove('hidden');
  }

  window.vbUseAdUnlockedWithdraw = async () => {
    const user = auth.currentUser;
    if (!user) return;
    const adSt = readWithdrawAdsState(user.uid);
    if (!adSt.unlocked) {
      window.showToast(`Watch ${ADS_TARGET - adSt.count} more ads to unlock instant withdraw.`);
      return;
    }
    try {
      await openPreparedKycModal(user, true);
    } catch (e) {
      window.showToast('Could not open withdrawal form. Try again.');
    }
  };

  window.requestWithdraw = async () => {
    const user = auth.currentUser;
    if (!user) return;
    const adSt = readWithdrawAdsState(user.uid);
    const streak = typeof window.vbGetCurrentStoryStreak === 'function' ? window.vbGetCurrentStoryStreak() : 0;

    if (adSt.unlocked) {
      try { await openPreparedKycModal(user, true); }
      catch (e) { window.showToast('Could not open withdrawal form. Try again.'); }
      return;
    }

    if (streak >= REQUIRED_STREAK) {
      try { await openPreparedKycModal(user, false); }
      catch (e) { window.showToast('Could not open withdrawal form. Try again.'); }
      return;
    }

    document.getElementById('vb-unity-withdraw-alt')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (typeof window.openProConfirm === 'function') {
      window.openProConfirm(
        `15-Day Story Streak needed (${streak}/15). Watch 20 short ads instead to unlock Instant Withdraw? (${adSt.count}/20 done)`,
        () => {
          if (typeof window.vbWatchWithdrawAd === 'function') window.vbWatchWithdrawAd();
        }
      );
    } else if (typeof window.vbWatchWithdrawAd === 'function') {
      window.vbWatchWithdrawAd();
    }
  };

  const origRefreshElig = window.vbRefreshWalletEligibilityUI;
  window.vbRefreshWalletEligibilityUI = () => {
    if (typeof origRefreshElig === 'function') origRefreshElig();
    const user = auth.currentUser;
    if (!user) return;
    const adSt = readWithdrawAdsState(user.uid);
    const mainBtn = document.getElementById('vb-main-withdraw-btn');
    if (mainBtn && adSt.unlocked && mainBtn.textContent.indexOf('Track Live') === -1) {
      mainBtn.classList.remove('is-locked');
      mainBtn.innerHTML = '<i class="fa-solid fa-unlock-keyhole"></i> Withdraw via UPI (20 Ads Ready)';
    }
  };
})();
// =========================================================================
// VIBELY V5 MASTER UPGRADE MODULE
// 1. In-App Share -> Share Any Post/Reel to Your Story with Custom Music
// 2. Note Likes (Everyone can like notes + live count + notification)
// 3. Upgraded Instagram Messenger (Username Search + Album Photo/Video + Voice Message + Crash Fix)
// 4. Green Online Badge Below Profile Picture + Live Presence Heartbeat
// 5. Universal Profile Avatar (Story if Active, else Profile) & Name (Always Profile) Clicks
// 6. Anti-Lag Smooth Video Engine (Bandwidth-First Playback + Max 3 Decoders + Stall Recovery)
// =========================================================================
(function initVibelyV5MasterSuite() {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const safeUrl = (u, fb = 'https://picsum.photos/100') => {
    const r = String(u || '').trim();
    return /^(https?:\/\/|blob:|data:image\/)/i.test(r) ? esc(r) : fb;
  };
  const isVidUrl = (url) => isVideoMediaUrl(url);
  const getU = (uid) => (window.allUsers || allUsers || []).find(u => (u.uid || u.id) === uid) || { uid, name: 'User', avatar: 'https://picsum.photos/100' };
  const makeChatId = (u1, u2) => u1 < u2 ? `${u1}_${u2}` : `${u2}_${u1}`;

  /* =========================================================
     LIVE ACTIVE STORIES MAP & ONLINE STATUS HELPERS
     ========================================================= */
  window.vbLiveStoriesByUid = window.vbLiveStoriesByUid || {};

  function rebuildLiveStoriesFromMemory() {
    const map = {};
    const meUid = auth.currentUser?.uid;
    if (meUid && Array.isArray(myActiveStories) && myActiveStories.length) {
      map[meUid] = [...myActiveStories];
    }
    if (groupedStories && typeof groupedStories === 'object') {
      Object.keys(groupedStories).forEach(k => {
        if (Array.isArray(groupedStories[k]) && groupedStories[k].length) {
          map[k] = [...groupedStories[k]];
        }
      });
    }
    window.vbLiveStoriesByUid = map;
    refreshAllAvatarRingsAndOnlineDots();
  }

  async function syncLiveStoriesMap() {
    if (!auth.currentUser) return;
    if (typeof window.vbRefreshStoriesFromServer === 'function') {
      await window.vbRefreshStoriesFromServer();
    }
    rebuildLiveStoriesFromMemory();
  }

  if (typeof window.vbRefreshStoriesFromServer === 'function') {
    const _origRefreshSt = window.vbRefreshStoriesFromServer;
    window.vbRefreshStoriesFromServer = async () => {
      await _origRefreshSt();
      rebuildLiveStoriesFromMemory();
    };
  }

  window.vbGetActiveStoriesForUid = (uid) => {
    if (!uid) return [];
    const meUid = auth.currentUser?.uid;
    const raw = (window.vbLiveStoriesByUid && window.vbLiveStoriesByUid[uid])
      || (uid === meUid ? myActiveStories : (groupedStories && groupedStories[uid]))
      || [];
    if (!raw.length) return [];
    const now = Date.now();
    const active = raw.filter(s => {
      const exp = s.expiresAt?.toMillis ? s.expiresAt.toMillis() : (s.expiresAt ? new Date(s.expiresAt).getTime() : 0);
      return !exp || exp > now;
    });
    if (!active.length) return [];
    if (uid === meUid) return active;
    const owner = getU(uid);
    const cf = Array.isArray(owner.closeFriends) ? owner.closeFriends : [];
    return active.filter(s => !s.closeFriendsOnly || cf.includes(meUid));
  };

  window.vbIsUserOnline = (userObj) => {
    if (!userObj) return false;
    const uid = userObj.uid || userObj.id;
    if (auth.currentUser && uid === auth.currentUser.uid) return true;
    const last = Number(userObj.lastActiveAt || 0);
    if (userObj.isOnline === true && last && (Date.now() - last) < 180000) return true;
    return last > 0 && (Date.now() - last) < 150000;
  };

  /* =========================================================
     UPDATE #5: UNIVERSAL AVATAR (STORY FIRST) & NAME (PROFILE)
     ========================================================= */
  window.vbOpenStoryOwnerProfile = () => {
    const targetUid = window.activeStoryUser || activeStoryUser;
    if (typeof window.closeStoryViewer === 'function') window.closeStoryViewer();
    if (targetUid && typeof window.viewProfile === 'function') window.viewProfile(targetUid);
  };

  window.vbHandleAvatarClick = (uid, ev) => {
    if (ev) { ev.preventDefault(); ev.stopPropagation(); }
    if (!uid) return;
    const meUid = auth.currentUser?.uid;
    const stories = window.vbGetActiveStoriesForUid(uid);
    if (stories.length > 0) {
      if (typeof window.closeModals === 'function') window.closeModals();
      if (typeof window.vbCloseNoteViewer === 'function') window.vbCloseNoteViewer();
      if (typeof window.vbOpenHighlightStories === 'function') {
        window.vbOpenHighlightStories(uid, stories);
      } else if (typeof window.startStoryViewer === 'function') {
        window.startStoryViewer(uid, uid === meUid);
      }
      return;
    }
    window.vbHandleNameClick(uid, ev);
  };

  window.vbHandleNameClick = (uid, ev) => {
    if (ev) { ev.preventDefault(); ev.stopPropagation(); }
    if (!uid) return;
    if (typeof window.closeModals === 'function') window.closeModals();
    if (typeof window.vbCloseNoteViewer === 'function') window.vbCloseNoteViewer();
    if (typeof window.viewProfile === 'function') window.viewProfile(uid);
  };

  window.vbHandleProfileAvatarClick = (ev) => {
    const uid = window.currentProfileViewUid || window.globalProfileUid || auth.currentUser?.uid;
    if (!uid) return;
    const stories = window.vbGetActiveStoriesForUid(uid);
    if (stories.length > 0) {
      window.vbHandleAvatarClick(uid, ev);
    }
  };

  // Clicking profile name on feed always opens profile; avatar click is wired separately to open Story first
  window.handleFeedProfileClick = (uid) => window.vbHandleNameClick(uid);

  function wireAvatarAndNameHandlers() {
    // 1. Home Feed Post & Reel Headers
    document.querySelectorAll('.post-user-info').forEach(el => {
      if (el.dataset.vbSplitClick === '1') return;
      const rawClick = el.getAttribute('onclick') || '';
      const m = rawClick.match(/['"]([^'"]+)['"]/);
      if (!m) return;
      const uid = m[1];
      el.dataset.vbSplitClick = '1';
      el.dataset.vbUid = uid;
      el.removeAttribute('onclick');
      const av = el.querySelector('.feed-story-ring, img');
      const nameEl = el.querySelector('span');
      if (av) {
        av.style.cursor = 'pointer';
        av.addEventListener('click', (e) => window.vbHandleAvatarClick(uid, e));
      }
      if (nameEl) {
        nameEl.style.cursor = 'pointer';
        nameEl.addEventListener('click', (e) => window.vbHandleNameClick(uid, e));
      }
    });

    // 2. Full-Screen Reels User Header
    document.querySelectorAll('.reel-user').forEach(el => {
      if (el.dataset.vbSplitClick === '1') return;
      const rawClick = el.getAttribute('onclick') || '';
      const m = rawClick.match(/['"]([^'"]+)['"]/);
      if (!m) return;
      const uid = m[1];
      el.dataset.vbSplitClick = '1';
      el.dataset.vbUid = uid;
      el.removeAttribute('onclick');
      const av = el.querySelector('img');
      const nameEl = el.querySelector('span');
      if (av) {
        av.style.cursor = 'pointer';
        av.addEventListener('click', (e) => window.vbHandleAvatarClick(uid, e));
      }
      if (nameEl) {
        nameEl.style.cursor = 'pointer';
        nameEl.addEventListener('click', (e) => window.vbHandleNameClick(uid, e));
      }
    });

    // 3. Comments & Reel Comments
    document.querySelectorAll('.vb-ig-comment').forEach(el => {
      if (el.dataset.vbSplitClick === '1') return;
      const av = el.querySelector('.vb-ig-comment-av');
      const nm = el.querySelector('.vb-ig-comment-head strong');
      const raw = (av?.getAttribute('onclick') || nm?.getAttribute('onclick') || '');
      const m = raw.match(/viewProfile\(['"]([^'"]+)['"]\)/);
      if (!m) return;
      const uid = m[1];
      el.dataset.vbSplitClick = '1';
      el.dataset.vbUid = uid;
      if (av) {
        av.removeAttribute('onclick');
        av.addEventListener('click', (e) => window.vbHandleAvatarClick(uid, e));
      }
      if (nm) {
        nm.removeAttribute('onclick');
        nm.addEventListener('click', (e) => window.vbHandleNameClick(uid, e));
      }
    });

    // 4. Follow / Likes List Modal
    document.querySelectorAll('.follow-list-item').forEach(el => {
      if (el.dataset.vbSplitClick === '1') return;
      const btn = el.querySelector('[data-vb-follow-uid]');
      const uid = btn?.getAttribute('data-vb-follow-uid');
      if (!uid) return;
      el.dataset.vbSplitClick = '1';
      el.dataset.vbUid = uid;
      const av = el.querySelector('img');
      if (av) av.addEventListener('click', (e) => window.vbHandleAvatarClick(uid, e));
    });
  }

  async function updateProfileOnlineBadge(uid) {
    const badge = document.getElementById('vb-profile-online-badge');
    if (!badge || !uid) return;
    let u = getU(uid);
    if (auth.currentUser && uid !== auth.currentUser.uid) {
      try {
        const snap = await getDoc(doc(db, 'users', uid));
        if (snap.exists()) {
          const fresh = { id: snap.id, uid: snap.id, ...snap.data() };
          const idx = allUsers.findIndex(x => (x.uid || x.id) === uid);
          if (idx >= 0) allUsers[idx] = { ...allUsers[idx], ...fresh };
          else allUsers.push(fresh);
          window.allUsers = allUsers;
          u = fresh;
        }
      } catch (e) {}
    }
    const online = window.vbIsUserOnline(u);
    badge.classList.toggle('hidden', !online);
  }

  function refreshAllAvatarRingsAndOnlineDots() {
    const profUid = window.currentProfileViewUid || window.globalProfileUid || auth.currentUser?.uid;
    if (profUid) {
      const profAvWrap = document.querySelector('#profile-page .profile-avatar');
      const hasStory = window.vbGetActiveStoriesForUid(profUid).length > 0;
      if (profAvWrap) profAvWrap.classList.toggle('vb-profile-has-story', hasStory);
      const badge = document.getElementById('vb-profile-online-badge');
      if (badge) badge.classList.toggle('hidden', !window.vbIsUserOnline(getU(profUid)));
    }
    document.querySelectorAll('[data-vb-uid]').forEach(el => {
      const uid = el.dataset.vbUid;
      if (!uid) return;
      const hasStory = window.vbGetActiveStoriesForUid(uid).length > 0;
      const av = el.querySelector('img');
      if (av && !av.closest('.feed-story-ring')) {
        av.classList.toggle('vb-has-story-ring', hasStory);
      }
    });
    if (window.actChatU) {
      const chatAv = document.getElementById('chat-user-avatar');
      if (chatAv) chatAv.classList.toggle('vb-has-story-ring', window.vbGetActiveStoriesForUid(window.actChatU).length > 0);
    }
  }

  if (typeof window.viewProfile === 'function') {
    const _origViewProfile = window.viewProfile;
    window.viewProfile = (uid) => {
      _origViewProfile(uid);
      const target = uid || auth.currentUser?.uid;
      setTimeout(() => {
        updateProfileOnlineBadge(target);
        refreshAllAvatarRingsAndOnlineDots();
      }, 120);
    };
  }

  if (typeof window.openPostViewer === 'function') {
    const _origOpenPV = window.openPostViewer;
    window.openPostViewer = (postId) => {
      _origOpenPV(postId);
      const post = (window.allPosts || allPosts || []).find(p => p.id === postId);
      const info = document.getElementById('pv-user-info');
      if (post && info) {
        info.dataset.vbUid = post.uid;
        const av = info.querySelector('img');
        const sp = info.querySelector('span');
        if (av) {
          av.style.cursor = 'pointer';
          av.classList.toggle('vb-has-story-ring', window.vbGetActiveStoriesForUid(post.uid).length > 0);
          av.onclick = (e) => window.vbHandleAvatarClick(post.uid, e);
        }
        if (sp) {
          sp.style.cursor = 'pointer';
          sp.onclick = (e) => window.vbHandleNameClick(post.uid, e);
        }
      }
    };
  }

  /* =========================================================
     UPDATE #1: IN-APP SHARE -> SHARE POST/REEL TO STORY + CUSTOM MUSIC
     ========================================================= */
  let vbShareStoryTarget = null;
  let vbShareStoryMusic = null;
  let vbShareStoryAudio = null;
  window._vbMusicTargetMode = 'upload';

  function stopShareStoryAudio() {
    if (vbShareStoryAudio) {
      try { vbShareStoryAudio.pause(); vbShareStoryAudio.currentTime = 0; } catch (e) {}
      vbShareStoryAudio = null;
    }
    const btn = document.getElementById('vb-ss-music-play');
    if (btn) { btn.classList.remove('playing'); btn.innerHTML = '<i class="fas fa-play"></i>'; }
  }

  function renderShareStoryMusicUI() {
    const box = document.getElementById('vb-ss-music-badge');
    const nm = document.getElementById('vb-ss-music-name');
    if (!box || !nm) return;
    if (vbShareStoryMusic?.url) {
      nm.textContent = vbShareStoryMusic.name || 'Custom Music';
      box.classList.remove('hidden');
    } else {
      box.classList.add('hidden');
    }
  }

  if (typeof window.openShareModal === 'function') {
    const _origOpenShare = window.openShareModal;
    window.openShareModal = (mediaId, type = 'post') => {
      window._vbShareMediaId = mediaId;
      window._vbShareMediaType = type || 'post';
      _origOpenShare(mediaId, type);
    };
  }

  if (typeof window.selectMusic === 'function') {
    const _origSelectMusic = window.selectMusic;
    window.selectMusic = (url, name) => {
      if (window._vbMusicTargetMode === 'shareStory') {
        vbShareStoryMusic = { url, name, localFile: null };
        renderShareStoryMusicUI();
        if (typeof window.closeMusicModal === 'function') window.closeMusicModal();
        stopShareStoryAudio();
        vbShareStoryAudio = new Audio(url);
        if (typeof window.vbPlayJsAudio === 'function') window.vbPlayJsAudio(vbShareStoryAudio);
        else vbShareStoryAudio.play().catch(() => {});
        const btn = document.getElementById('vb-ss-music-play');
        if (btn) { btn.classList.add('playing'); btn.innerHTML = '<i class="fas fa-pause"></i>'; }
        window.showToast('🎵 Custom music attached to your story!');
        return;
      }
      _origSelectMusic(url, name);
    };
  }

  if (typeof window.handleLocalAudioUpload === 'function') {
    const _origLocalAudio = window.handleLocalAudioUpload;
    window.handleLocalAudioUpload = (e) => {
      if (window._vbMusicTargetMode === 'shareStory') {
        const file = e.target.files?.[0];
        if (!file || !file.type.startsWith('audio/')) return window.showToast('Please select a valid audio file.');
        const url = URL.createObjectURL(file);
        const name = file.name.replace(/\.[^/.]+$/, '');
        vbShareStoryMusic = { url, name, localFile: file };
        renderShareStoryMusicUI();
        if (typeof window.closeMusicModal === 'function') window.closeMusicModal();
        stopShareStoryAudio();
        vbShareStoryAudio = new Audio(url);
        if (typeof window.vbPlayJsAudio === 'function') window.vbPlayJsAudio(vbShareStoryAudio);
        else vbShareStoryAudio.play().catch(() => {});
        const btn = document.getElementById('vb-ss-music-play');
        if (btn) { btn.classList.add('playing'); btn.innerHTML = '<i class="fas fa-pause"></i>'; }
        window.showToast('🎵 Custom audio attached to your story!');
        e.target.value = '';
        return;
      }
      _origLocalAudio(e);
    };
  }

  if (typeof window.closeMusicModal === 'function') {
    const _origCloseMusic = window.closeMusicModal;
    window.closeMusicModal = () => {
      _origCloseMusic();
      if (document.getElementById('vb-share-story-modal')?.classList.contains('hidden')) {
        window._vbMusicTargetMode = 'upload';
      }
    };
  }

  window.vbOpenShareToStoryModal = async () => {
    const id = window._vbShareMediaId;
    const type = window._vbShareMediaType || 'post';
    if (!id || !auth.currentUser) return window.showToast('Select a post or reel first.');

    let item = type === 'reel'
      ? (window.allReelsGlobal || []).find(r => r.id === id)
      : (window.allPosts || allPosts || []).find(p => p.id === id);

    if (!item) {
      try {
        const snap = await getDoc(doc(db, type === 'reel' ? 'reels' : 'posts', id));
        if (snap.exists()) item = { id: snap.id, ...snap.data() };
      } catch (e) {}
    }
    if (!item || !item.mediaUrl) return window.showToast('Post media unavailable.');

    const owner = getU(item.uid);
    vbShareStoryTarget = {
      id: item.id,
      type,
      mediaUrl: item.mediaUrl,
      caption: item.caption || '',
      uid: item.uid,
      creatorName: owner.name || 'Creator',
      creatorAvatar: owner.avatar || 'https://picsum.photos/100'
    };
    vbShareStoryMusic = item.musicUrl ? { url: item.musicUrl, name: item.musicName || 'Original Audio', localFile: null } : null;
    stopShareStoryAudio();

    document.getElementById('share-modal')?.classList.add('hidden');
    const stage = document.getElementById('vb-ss-preview-stage');
    const isV = isVidUrl(item.mediaUrl);
    if (stage) {
      stage.innerHTML = `
        <div class="vb-ss-card">
          <div class="vb-ss-card-head">
            <img src="${safeUrl(vbShareStoryTarget.creatorAvatar)}" alt="">
            <span>${esc(vbShareStoryTarget.creatorName)}</span>
          </div>
          <div class="vb-ss-card-media">
            ${isV
              ? `<video src="${safeUrl(item.mediaUrl)}" autoplay muted loop playsinline webkit-playsinline></video>`
              : `<img src="${safeUrl(item.mediaUrl)}" alt="">`}
          </div>
          ${item.caption ? `<div class="vb-ss-card-cap">${esc(item.caption)}</div>` : ''}
        </div>`;
    }
    const noteIn = document.getElementById('vb-ss-note-input');
    if (noteIn) noteIn.value = '';
    const cfCb = document.getElementById('vb-ss-cf-checkbox');
    if (cfCb) cfCb.checked = false;
    renderShareStoryMusicUI();
    document.getElementById('vb-share-story-modal')?.classList.remove('hidden');
    if (typeof window.vbSyncNativeLayerLock === 'function') window.vbSyncNativeLayerLock();
  };

  window.vbCloseShareToStoryModal = () => {
    window._vbMusicTargetMode = 'upload';
    stopShareStoryAudio();
    document.getElementById('vb-share-story-modal')?.classList.add('hidden');
    if (typeof window.vbSyncNativeLayerLock === 'function') window.vbSyncNativeLayerLock();
  };

  window.vbOpenMusicForShareStory = () => {
    window._vbMusicTargetMode = 'shareStory';
    if (typeof window.openMusicModal === 'function') window.openMusicModal();
  };

  window.vbRemoveShareStoryMusic = () => {
    stopShareStoryAudio();
    vbShareStoryMusic = null;
    renderShareStoryMusicUI();
  };

  window.vbToggleShareStoryMusicPlay = () => {
    if (!vbShareStoryMusic?.url) return;
    const btn = document.getElementById('vb-ss-music-play');
    if (vbShareStoryAudio && !vbShareStoryAudio.paused) {
      vbShareStoryAudio.pause();
      if (btn) { btn.classList.remove('playing'); btn.innerHTML = '<i class="fas fa-play"></i>'; }
      return;
    }
    stopShareStoryAudio();
    vbShareStoryAudio = new Audio(vbShareStoryMusic.url);
    if (typeof window.vbPlayJsAudio === 'function') window.vbPlayJsAudio(vbShareStoryAudio);
    else vbShareStoryAudio.play().catch(() => {});
    if (btn) { btn.classList.add('playing'); btn.innerHTML = '<i class="fas fa-pause"></i>'; }
  };

  async function uploadBlobToCloudinary(fileOrBlob, filename = 'media') {
    const cfg = window.CLOUDINARY_CONFIG?.postStory || { cloudName: 'jpkp0bd0', uploadPreset: 'Insta Story' };
    const fd = new FormData();
    fd.append('file', fileOrBlob, filename);
    fd.append('upload_preset', cfg.uploadPreset);
    const res = await fetch(`https://api.cloudinary.com/v1_1/${cfg.cloudName}/auto/upload`, { method: 'POST', body: fd });
    if (!res.ok) throw new Error('Cloud upload failed');
    return await res.json();
  }

  window.vbPublishSharedStory = async () => {
    const me = auth.currentUser;
    if (!me || !vbShareStoryTarget) return;
    const btn = document.getElementById('vb-ss-publish-btn');
    if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Sharing...'; }
    try {
      let finalMusicUrl = vbShareStoryMusic?.url || null;
      let finalMusicName = vbShareStoryMusic?.name || '';
      if (vbShareStoryMusic?.localFile) {
        const up = await uploadBlobToCloudinary(vbShareStoryMusic.localFile, vbShareStoryMusic.localFile.name || 'story_audio.mp3');
        finalMusicUrl = up.secure_url;
      }
      const overlayText = (document.getElementById('vb-ss-note-input')?.value || '').trim();
      const cfOnly = !!document.getElementById('vb-ss-cf-checkbox')?.checked;
      const storyDoc = {
        uid: me.uid,
        mediaUrl: vbShareStoryTarget.mediaUrl,
        caption: overlayText || vbShareStoryTarget.caption || '',
        storyOverlayText: overlayText,
        isSharedPost: true,
        sharedPostId: vbShareStoryTarget.id,
        sharedMediaType: vbShareStoryTarget.type,
        sharedFromUid: vbShareStoryTarget.uid,
        sharedFromName: vbShareStoryTarget.creatorName,
        sharedFromAvatar: vbShareStoryTarget.creatorAvatar,
        sharedCaption: vbShareStoryTarget.caption || '',
        ...(finalMusicUrl ? { musicUrl: finalMusicUrl, musicName: finalMusicName } : {}),
        closeFriendsOnly: cfOnly,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        timestamp: serverTimestamp(),
        viewers: [],
        likes: [],
        comments: []
      };
      await addDoc(collection(db, 'stories'), storyDoc);
      await updateDoc(doc(db, 'users', me.uid), { lastStoryAt: Date.now() }).catch(() => {});
      if (vbShareStoryTarget.uid !== me.uid && typeof window.vbSendNotif === 'function') {
        window.vbSendNotif(vbShareStoryTarget.uid, 'story_share', vbShareStoryTarget.id, {
          mediaType: vbShareStoryTarget.type,
          mediaThumb: vbShareStoryTarget.mediaUrl,
          previewText: 'shared your post to their story'
        });
      }
      window.vbCloseShareToStoryModal();
      await syncLiveStoriesMap();
      if (typeof window.vbRecordDailyUpload === 'function') window.vbRecordDailyUpload('story');
      if (typeof window.vbRecordWeeklyMission === 'function') window.vbRecordWeeklyMission('story');
      if (typeof window.vbRecordCreatorMilestone === 'function') window.vbRecordCreatorMilestone('story');
      window.showToast('✨ Shared to your Story!');
    } catch (e) {
      console.error('Share to story failed:', e);
      window.showToast('Could not share to story. Check internet connection.');
    } finally {
      if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-paper-plane" style="margin-right:6px;"></i> Share to Your Story'; }
    }
  };

  if (typeof window.renderStoryMedia === 'function') {
    const _origRenderStory = window.renderStoryMedia;
    window.renderStoryMedia = () => {
      _origRenderStory();
      const s = typeof window.vbGetCurrentStoryObj === 'function' ? window.vbGetCurrentStoryObj() : null;
      const mc = document.getElementById('story-media-container');
      if (!s || !mc || !s.isSharedPost) return;
      const badge = document.createElement('div');
      badge.className = 'vb-story-shared-pill';
      badge.innerHTML = `
        <img src="${safeUrl(s.sharedFromAvatar)}" alt="">
        <div style="min-width:0;flex:1;">
          <div class="vb-ssp-title">Shared from <b>${esc(s.sharedFromName || 'Creator')}</b></div>
          ${s.storyOverlayText ? `<div class="vb-ssp-note">${esc(s.storyOverlayText)}</div>` : '<div class="vb-ssp-sub">Tap to view original post →</div>'}
        </div>`;
      badge.onclick = (e) => {
        e.stopPropagation();
        if (typeof window.closeStoryViewer === 'function') window.closeStoryViewer();
        if (s.sharedMediaType === 'reel') window.navigateTo('reels', s.sharedPostId);
        else window.openPostViewer(s.sharedPostId);
      };
      mc.appendChild(badge);
    };
  }

  /* =========================================================
     UPDATE #2: NOTE LIKES (EVERYONE CAN LIKE NOTES)
     ========================================================= */
  let vbViewingNoteUid = null;
  const vbNoteLikesCache = new Map();

  async function fetchNoteLikes(uid, note) {
    const key = `${uid}_${note?.timestamp || 0}`;
    const baseLikes = Array.isArray(note?.likes) ? [...note.likes] : [];
    try {
      const snap = await getDoc(doc(db, 'note_likes', key));
      if (snap.exists() && Array.isArray(snap.data().likes)) {
        const merged = [...new Set([...baseLikes, ...snap.data().likes])];
        vbNoteLikesCache.set(key, merged);
        return merged;
      }
    } catch (e) {}
    const merged = [...new Set([...baseLikes, ...(vbNoteLikesCache.get(key) || [])])];
    vbNoteLikesCache.set(key, merged);
    return merged;
  }

  function paintNoteLikeUI(likes) {
    const meUid = auth.currentUser?.uid;
    const isLiked = !!(meUid && likes.includes(meUid));
    const btn = document.getElementById('vb-nv-like-btn');
    const cnt = document.getElementById('vb-nv-like-count');
    const txt = document.getElementById('vb-nv-likers-txt');
    if (btn) {
      btn.classList.toggle('liked', isLiked);
      btn.innerHTML = `<i class="${isLiked ? 'fa-solid' : 'fa-regular'} fa-heart"></i> <span>${isLiked ? 'Liked' : 'Like Note'}</span>`;
    }
    if (cnt) cnt.textContent = likes.length > 0 ? `${likes.length} ${likes.length === 1 ? 'like' : 'likes'}` : 'Be the first to like';
    if (txt) {
      if (likes.length > 0) {
        const first = getU(likes[0]).name || 'Someone';
        txt.textContent = likes.length === 1 ? `Liked by ${first}` : `Liked by ${first} and ${likes.length - 1} others`;
        txt.style.display = 'block';
      } else {
        txt.style.display = 'none';
      }
    }
  }

  window.vbToggleNoteLike = async () => {
    const me = auth.currentUser;
    if (!me || !vbViewingNoteUid) return;
    const u = getU(vbViewingNoteUid);
    const note = u?.activeNote;
    if (!note) return;

    const key = `${vbViewingNoteUid}_${note.timestamp || 0}`;
    let likes = [...(vbNoteLikesCache.get(key) || (Array.isArray(note.likes) ? note.likes : []))];
    const wasLiked = likes.includes(me.uid);
    likes = wasLiked ? likes.filter(x => x !== me.uid) : [...new Set([...likes, me.uid])];

    vbNoteLikesCache.set(key, likes);
    note.likes = likes;
    paintNoteLikeUI(likes);
    const btn = document.getElementById('vb-nv-like-btn');
    if (btn) { btn.classList.add('pop'); setTimeout(() => btn.classList.remove('pop'), 220); }
    if (typeof window.vbRenderNotesBar === 'function') window.vbRenderNotesBar();

    try {
      await updateDoc(doc(db, 'users', vbViewingNoteUid), {
        'activeNote.likes': wasLiked ? arrayRemove(me.uid) : arrayUnion(me.uid)
      });
    } catch (e) {
      try {
        await setDoc(doc(db, 'note_likes', key), {
          ownerUid: vbViewingNoteUid,
          noteTimestamp: note.timestamp || 0,
          likes: likes,
          updatedAt: Date.now()
        }, { merge: true });
      } catch (e2) { console.warn('Note like cloud fallback skipped:', e2); }
    }

    if (!wasLiked && vbViewingNoteUid !== me.uid && typeof window.vbSendNotif === 'function') {
      window.vbSendNotif(vbViewingNoteUid, 'note_like', null, { previewText: note.text || 'your note' });
    }
  };

  if (typeof window.vbOpenNoteViewer === 'function') {
    const _origOpenNV = window.vbOpenNoteViewer;
    window.vbOpenNoteViewer = async (uid) => {
      vbViewingNoteUid = uid;
      _origOpenNV(uid);
      const av = document.getElementById('vb-nv-avatar');
      const ttl = document.getElementById('vb-nv-title');
      if (av) {
        av.style.cursor = 'pointer';
        av.onclick = (e) => window.vbHandleAvatarClick(uid, e);
      }
      if (ttl) {
        ttl.style.cursor = 'pointer';
        ttl.onclick = (e) => window.vbHandleNameClick(uid, e);
      }
      const u = getU(uid);
      const likes = await fetchNoteLikes(uid, u?.activeNote);
      if (vbViewingNoteUid === uid) paintNoteLikeUI(likes);
    };
  }

  if (typeof window.vbRenderNotesBar === 'function') {
    const _origRenderNotes = window.vbRenderNotesBar;
    window.vbRenderNotesBar = () => {
      _origRenderNotes();
      const bar = document.getElementById('vb-notes-bar');
      if (!bar) return;
      bar.querySelectorAll('.vb-note-item').forEach((item, idx) => {
        const clickAttr = item.getAttribute('onclick') || '';
        const m = clickAttr.match(/vbOpenNoteViewer\(['"]([^'"]+)['"]\)/);
        const uid = m ? m[1] : (idx === 0 ? auth.currentUser?.uid : null);
        if (!uid) return;
        const u = getU(uid);
        const note = u?.activeNote;
        if (!note) return;
        const key = `${uid}_${note.timestamp || 0}`;
        const likes = vbNoteLikesCache.get(key) || (Array.isArray(note.likes) ? note.likes : []);
        const oldBadge = item.querySelector('.vb-note-like-mini');
        if (oldBadge) oldBadge.remove();
        if (likes.length > 0) {
          const b = document.createElement('span');
          b.className = 'vb-note-like-mini';
          b.innerHTML = `❤️ ${likes.length}`;
          item.querySelector('.vb-note-bubble')?.appendChild(b);
        }
      });
    };
  }

  /* =========================================================
     UPDATE #3: UPGRADED INSTAGRAM MESSENGER
     (Username Search + Album Photo/Video + Voice Message + Crash Fix)
     ========================================================= */
  let vbActiveChatUnsubV5 = null;
  let vbActiveVoiceAudio = null;
  let vbActiveVoiceBtn = null;
  let vbMsgSearchTimer = null;

  function renderMessengerUserRow(u, subtitleText) {
    const uid = u.uid || u.id;
    const online = window.vbIsUserOnline(u);
    const hasStory = window.vbGetActiveStoriesForUid(uid).length > 0;
    const d = document.createElement('div');
    d.className = 'list-item vb-msg-row';
    d.onclick = () => window.openChat(uid);
    d.innerHTML = `
      <div class="vb-msg-av-wrap" data-vb-uid="${esc(uid)}" onclick="window.vbHandleAvatarClick('${esc(uid)}', event)">
        <img src="${safeUrl(u.avatar)}" class="${hasStory ? 'vb-has-story-ring' : ''}" alt="">
        ${online ? '<span class="vb-online-dot-sm" title="Online"></span>' : ''}
      </div>
      <div class="list-item-content">
        <strong style="cursor:pointer;" onclick="window.vbHandleNameClick('${esc(uid)}', event)">${esc(u.name || 'User')}</strong>
        <span>${online ? '<b style="color:#16a34a;">● Online</b> · ' : ''}${esc(subtitleText)}</span>
      </div>
      <button type="button" class="vb-msg-open-pill" onclick="event.stopPropagation();window.openChat('${esc(uid)}')" aria-label="Message"><i class="fa-regular fa-paper-plane"></i></button>`;
    return d;
  }

  window.renderMessagesList = async () => {
    const l = document.getElementById('messages-user-list');
    const me = auth.currentUser;
    if (!l || !me) return;
    const qRaw = (document.getElementById('messageSearch')?.value || '').trim();
    const q = qRaw.toLowerCase();
    const myObj = getU(me.uid);
    const myBlocked = Array.isArray(myObj.blockedUsers) ? myObj.blockedUsers : [];
    const recentIds = JSON.parse(localStorage.getItem('golpo_recent_chats_' + me.uid) || '[]');

    const eligible = (window.allUsers || allUsers || []).filter(u => {
      const uid = u.uid || u.id;
      return uid && uid !== me.uid && !u.isDeleted && !myBlocked.includes(uid) && !(u.blockedUsers || []).includes(me.uid);
    });

    l.innerHTML = '';

    if (q) {
      const matches = eligible.filter(u =>
        (u.name || '').toLowerCase().includes(q) ||
        (u.username || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().split('@')[0].includes(q)
      );
      if (matches.length) {
        const hdr = document.createElement('div');
        hdr.className = 'vb-msg-sec-hdr';
        hdr.textContent = `Search Results (${matches.length})`;
        l.appendChild(hdr);
        matches.slice(0, 40).forEach(u => l.appendChild(renderMessengerUserRow(u, u.username ? `@${u.username}` : 'Tap to message')));
      } else {
        l.innerHTML = '<div style="text-align:center;padding:28px;color:#8892a6;">Searching all users...</div>';
        clearTimeout(vbMsgSearchTimer);
        vbMsgSearchTimer = setTimeout(async () => {
          try {
            const snap = await getDocs(query(collection(db, 'users'), limit(250)));
            const found = [];
            snap.forEach(ds => {
              const u = { id: ds.id, uid: ds.id, ...ds.data() };
              if (u.uid === me.uid || u.isDeleted) return;
              if (myBlocked.includes(u.uid) || (u.blockedUsers || []).includes(me.uid)) return;
              if (
                (u.name || '').toLowerCase().includes(q) ||
                (u.username || '').toLowerCase().includes(q) ||
                (u.email || '').toLowerCase().includes(q)
              ) {
                found.push(u);
                if (!allUsers.some(x => (x.uid || x.id) === u.uid)) {
                  allUsers.push(u);
                  window.allUsers = allUsers;
                }
              }
            });
            if ((document.getElementById('messageSearch')?.value || '').trim().toLowerCase() !== q) return;
            l.innerHTML = '';
            if (!found.length) {
              l.innerHTML = '<div style="text-align:center;padding:32px;color:#8892a6;">No user found matching "' + esc(qRaw) + '"</div>';
              return;
            }
            const hdr = document.createElement('div');
            hdr.className = 'vb-msg-sec-hdr';
            hdr.textContent = `Search Results (${found.length})`;
            l.appendChild(hdr);
            found.slice(0, 30).forEach(u => l.appendChild(renderMessengerUserRow(u, 'Tap to message')));
          } catch (e) {
            l.innerHTML = '<div style="text-align:center;padding:32px;color:#8892a6;">No user found.</div>';
          }
        }, 280);
      }
      return;
    }

    const recentUsers = recentIds.map(id => eligible.find(u => (u.uid || u.id) === id)).filter(Boolean);
    if (recentUsers.length) {
      const h1 = document.createElement('div');
      h1.className = 'vb-msg-sec-hdr';
      h1.textContent = 'Recent Chats';
      l.appendChild(h1);
      recentUsers.forEach(u => l.appendChild(renderMessengerUserRow(u, 'Tap to open chat')));
    }

    const following = Array.isArray(myObj.following) ? myObj.following : [];
    const suggested = eligible
      .filter(u => !recentIds.includes(u.uid || u.id))
      .sort((a, b) =>
        ((window.vbIsUserOnline(b) ? 2 : 0) + (following.includes(b.uid) ? 1 : 0)) -
        ((window.vbIsUserOnline(a) ? 2 : 0) + (following.includes(a.uid) ? 1 : 0))
      )
      .slice(0, 20);

    if (suggested.length) {
      const h2 = document.createElement('div');
      h2.className = 'vb-msg-sec-hdr';
      h2.textContent = 'Active & Suggested';
      l.appendChild(h2);
      suggested.forEach(u => l.appendChild(renderMessengerUserRow(u, 'Send a message')));
    } else if (!recentUsers.length) {
      l.innerHTML = '<div style="text-align:center;padding:36px 20px;color:#8892a6;">Search a username above to start chatting!</div>';
    }
  };
  window.searchMessageUsers = () => window.renderMessagesList();

  window.renderShareList = () => {
    const q = (document.getElementById('shareSearchInput')?.value || '').trim().toLowerCase();
    const l = document.getElementById('share-users-list');
    const me = auth.currentUser;
    if (!l || !me) return;
    l.innerHTML = '';
    const myObj = getU(me.uid);
    const myBlocked = Array.isArray(myObj.blockedUsers) ? myObj.blockedUsers : [];
    const recentIds = JSON.parse(localStorage.getItem('golpo_recent_chats_' + me.uid) || '[]');
    let users = (window.allUsers || allUsers || []).filter(u => {
      const uid = u.uid || u.id;
      return uid && uid !== me.uid && !u.isDeleted && !myBlocked.includes(uid) && !(u.blockedUsers || []).includes(me.uid);
    });
    if (q) {
      users = users.filter(u => (u.name || '').toLowerCase().includes(q) || (u.username || '').toLowerCase().includes(q));
    } else {
      users.sort((a, b) => (recentIds.includes(b.uid) ? 1 : 0) - (recentIds.includes(a.uid) ? 1 : 0));
    }
    if (!users.length) {
      l.innerHTML = '<p style="text-align:center;color:#8892a6;padding:18px;">No matching users.</p>';
      return;
    }
    users.slice(0, 35).forEach(u => {
      const uid = u.uid || u.id;
      const d = document.createElement('div');
      d.className = 'share-user-item';
      d.innerHTML = `<div class="share-user-info"><img src="${safeUrl(u.avatar)}"><span style="font-weight:500;">${esc(u.name || 'User')}</span></div><button class="send-btn" id="send-btn-${esc(uid)}" onclick="sendSharedPost('${esc(uid)}')">Send</button>`;
      l.appendChild(d);
    });
  };

  window.openChat = async (uid) => {
    const me = auth.currentUser;
    if (!me || !uid || uid === me.uid) return;
    if (typeof isBlockedEitherWay === 'function' && await isBlockedEitherWay(uid)) {
      window.showToast('Chat unavailable due to block settings.');
      return;
    }
    const u = typeof window.vbEnsureUserLoaded === 'function' ? await window.vbEnsureUserLoaded(uid) : getU(uid);
    actChatU = uid;
    window.actChatU = uid;
    try {
      const k = 'golpo_recent_chats_' + me.uid;
      const rec = JSON.parse(localStorage.getItem(k) || '[]');
      if (!rec.includes(uid)) { rec.unshift(uid); localStorage.setItem(k, JSON.stringify(rec)); }
    } catch (e) {}

    const avEl = document.getElementById('chat-user-avatar');
    const nmEl = document.getElementById('chat-user-name');
    const stEl = document.getElementById('chat-user-status');
    const dotEl = document.getElementById('chat-user-active-dot');
    if (avEl) {
      avEl.src = u.avatar || 'https://picsum.photos/100';
      avEl.classList.toggle('vb-has-story-ring', window.vbGetActiveStoriesForUid(uid).length > 0);
    }
    if (nmEl) nmEl.innerText = u.name || 'User';
    const online = window.vbIsUserOnline(u);
    if (dotEl) dotEl.classList.toggle('hidden', !online);
    if (stEl) stEl.textContent = online ? '● Active now' : (u.lastActiveAt ? `Active ${window.vbTimeAgo ? window.vbTimeAgo(u.lastActiveAt) : ''} ago` : 'Vibely Chat');

    window.navigateTo('chat');
    if (chatUnsub) { try { chatUnsub(); } catch (e) {} chatUnsub = null; }
    if (vbActiveChatUnsubV5) { try { vbActiveChatUnsubV5(); } catch (e) {} vbActiveChatUnsubV5 = null; }

    const cId = makeChatId(me.uid, uid);
    vbActiveChatUnsubV5 = onSnapshot(query(collection(db, `chats/${cId}/messages`), orderBy('timestamp', 'desc'), limit(60)), (snap) => {
      const area = document.getElementById('chat-messages-area');
      if (!area) return;
      area.innerHTML = '';
      const ordered = [...snap.docs].reverse();
      ordered.forEach(ds => {
        const m = { id: ds.id, ...ds.data() };
        const isMe = m.sender === me.uid;
        const d = document.createElement('div');
        d.className = `chat-bubble ${isMe ? 'sent' : 'received'}`;

        if (m.mediaKind === 'image' && m.mediaUrl) {
          d.classList.add('vb-chat-media-bubble');
          d.innerHTML = `<img src="${safeUrl(m.mediaUrl)}" class="vb-chat-img" loading="lazy" onclick="window.vbOpenChatLightbox('${safeUrl(m.mediaUrl)}')" alt="Photo">`;
        } else if (m.mediaKind === 'video' && m.mediaUrl) {
          d.classList.add('vb-chat-media-bubble');
          d.innerHTML = `<video src="${safeUrl(m.mediaUrl)}" class="vb-chat-vid vb-no-buf" controls playsinline webkit-playsinline preload="metadata"></video>`;
        } else if (m.mediaKind === 'audio' && m.audioUrl) {
          const dur = m.audioDuration || '0:05';
          d.classList.add('vb-voice-bubble');
          d.innerHTML = `
            <div class="vb-voice-player">
              <button type="button" class="vb-voice-play-btn" onclick="window.vbToggleVoicePlayback('${safeUrl(m.audioUrl)}', this)" aria-label="Play voice message">
                <i class="fa-solid fa-play"></i>
              </button>
              <div class="vb-voice-wave">
                <div class="vb-voice-bars"><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span></div>
                <div class="vb-voice-prog"><div class="vb-voice-prog-fill"></div></div>
              </div>
              <span class="vb-voice-dur">${esc(dur)}</span>
            </div>`;
        } else if (m.postId) {
          let p = (window.allPosts || allPosts || []).find(pt => pt.id === m.postId) || (window.allReelsGlobal || []).find(pt => pt.id === m.postId);
          if (p) {
            d.innerHTML = `<div style="font-size:11.5px;margin-bottom:6px;opacity:.85;">Shared a ${esc(m.mediaType || 'post')}</div>
              <div class="chat-shared-post" onclick="closeModals(null);${m.mediaType === 'reel' ? `window.navigateTo('reels','${esc(p.id)}')` : `openPostViewer('${esc(p.id)}')`}">
              ${isVidUrl(p.mediaUrl) ? `<video src="${safeUrl(p.mediaUrl)}" muted style="width:100%;border-radius:12px;"></video>` : `<img src="${safeUrl(p.mediaUrl)}" style="width:100%;border-radius:12px;">`}
              </div>`;
          } else {
            d.innerHTML = '<i>Media unavailable</i>';
          }
        } else {
          const msgTxt = document.createElement('div');
          msgTxt.textContent = m.text || '';
          d.appendChild(msgTxt);
        }

        const metaRow = document.createElement('div');
        metaRow.className = 'vb-msg-foot';
        const tm = m.timestamp ? new Date(Number(m.timestamp)).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
        metaRow.innerHTML = `<span>${esc(tm)}</span>`;
        if (isMe) {
          const del = document.createElement('button');
          del.type = 'button';
          del.textContent = 'Delete';
          del.className = 'vb-msg-del-btn';
          del.onclick = (ev) => { ev.stopPropagation(); window.deleteChatMessage(m.id, window.actChatU); };
          metaRow.appendChild(del);
        }
        d.appendChild(metaRow);
        area.appendChild(d);
      });
      area.scrollTop = area.scrollHeight;
    });
  };

  window.vbHandleChatMediaPick = async (input) => {
    const file = input?.files?.[0];
    if (input) input.value = '';
    const me = auth.currentUser;
    const targetUid = window.actChatU;
    if (!file || !me || !targetUid) return;
    if (typeof isBlockedEitherWay === 'function' && await isBlockedEitherWay(targetUid)) {
      return window.showToast('Cannot send media: user is blocked.');
    }

    const isVid = (file.type || '').startsWith('video/') || /\.(mp4|webm|mov|m4v|3gp|mkv)$/i.test(file.name || '');
    if (isVid && file.size > 22 * 1024 * 1024) {
      return window.showToast('⚠️ Video must be under 22 MB to send in chat.');
    }

    window.showToast(isVid ? '🎬 Sending video...' : '📷 Sending photo...');
    try {
      let uploadFile = file;
      if (!isVid && typeof compressImage === 'function') {
        uploadFile = await compressImage(file, 1080, 0.75);
      }
      let finalUrl = '';
      if (isVid && uploadFile.size > 8 * 1024 * 1024) {
        const fd = new FormData();
        fd.append('file', uploadFile, uploadFile.name || 'chat_video.mp4');
        const r = await fetch(TG_WORKER_ORIGIN + '/upload', { method: 'POST', body: fd });
        const j = await r.json();
        if (!j.ok || !j.url) throw new Error('Video upload failed');
        finalUrl = j.url;
      } else {
        const up = await uploadBlobToCloudinary(uploadFile, uploadFile.name || (isVid ? 'chat_vid.mp4' : 'chat_img.jpg'));
        finalUrl = up.secure_url;
      }
      const cId = makeChatId(me.uid, targetUid);
      await addDoc(collection(db, `chats/${cId}/messages`), {
        sender: me.uid,
        mediaKind: isVid ? 'video' : 'image',
        mediaUrl: finalUrl,
        timestamp: Date.now()
      });
      window.showToast(isVid ? '✅ Video sent!' : '✅ Photo sent!');
    } catch (e) {
      console.error('Chat media upload error:', e);
      window.showToast('❌ Failed to send media. Check connection.');
    }
  };

  window.vbOpenChatLightbox = (url) => {
    const lb = document.getElementById('vb-chat-lightbox');
    const img = document.getElementById('vb-chat-lightbox-img');
    if (lb && img) { img.src = url; lb.classList.remove('hidden'); }
  };

  let vbRecStream = null, vbRecorder = null, vbRecChunks = [], vbRecStart = 0, vbRecTimer = null, vbRecCancelled = false;

  function formatSec(s) {
    const m = Math.floor(s / 60);
    const r = Math.floor(s % 60);
    return `${m}:${r < 10 ? '0' : ''}${r}`;
  }

  function cleanupVoiceRecorder() {
    clearInterval(vbRecTimer);
    vbRecTimer = null;
    if (vbRecStream) { vbRecStream.getTracks().forEach(t => t.stop()); vbRecStream = null; }
    document.getElementById('vb-voice-rec-bar')?.classList.add('hidden');
  }

  window.vbStartVoiceRecord = async () => {
    const me = auth.currentUser;
    if (!me || !window.actChatU) return;
    if (typeof window.vbStopAllMedia === 'function') window.vbStopAllMedia(null);

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
      window.showToast('🎙️ Mic recording unsupported in this WebView — pick an audio file instead.');
      document.getElementById('vb-chat-audio-fallback')?.click();
      return;
    }

    try {
      vbRecStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm'].find(m => MediaRecorder.isTypeSupported?.(m)) || '';
      vbRecChunks = [];
      vbRecCancelled = false;
      vbRecorder = mime ? new MediaRecorder(vbRecStream, { mimeType: mime }) : new MediaRecorder(vbRecStream);
      vbRecorder.ondataavailable = (ev) => { if (ev.data && ev.data.size > 0) vbRecChunks.push(ev.data); };
      vbRecorder.onstop = async () => {
        const durSec = Math.max(1, Math.round((Date.now() - vbRecStart) / 1000));
        const chunks = [...vbRecChunks];
        const wasCancelled = vbRecCancelled;
        const targetUid = window.actChatU;
        cleanupVoiceRecorder();
        if (wasCancelled || !chunks.length || !targetUid) return;

        const blob = new Blob(chunks, { type: vbRecorder?.mimeType || 'audio/webm' });
        window.showToast('🎙️ Sending voice message...');
        try {
          const ext = (blob.type || '').includes('mp4') ? 'm4a' : 'webm';
          const up = await uploadBlobToCloudinary(blob, `voice_${Date.now()}.${ext}`);
          const cId = makeChatId(me.uid, targetUid);
          await addDoc(collection(db, `chats/${cId}/messages`), {
            sender: me.uid,
            mediaKind: 'audio',
            audioUrl: up.secure_url,
            audioDuration: formatSec(durSec),
            timestamp: Date.now()
          });
        } catch (err) {
          console.error('Voice upload error:', err);
          window.showToast('❌ Voice message failed to send.');
        }
      };

      vbRecStart = Date.now();
      vbRecorder.start();
      const bar = document.getElementById('vb-voice-rec-bar');
      const tEl = document.getElementById('vb-voice-rec-timer');
      if (bar) bar.classList.remove('hidden');
      if (tEl) tEl.textContent = '0:00';
      vbRecTimer = setInterval(() => {
        const sec = Math.floor((Date.now() - vbRecStart) / 1000);
        if (tEl) tEl.textContent = formatSec(sec);
        if (sec >= 60) window.vbFinishVoiceRecord();
      }, 500);
    } catch (e) {
      cleanupVoiceRecorder();
      window.showToast('🎙️ Allow Microphone permission in App Settings (or pick an audio file).');
      document.getElementById('vb-chat-audio-fallback')?.click();
    }
  };

  window.vbCancelVoiceRecord = () => {
    vbRecCancelled = true;
    if (vbRecorder && vbRecorder.state !== 'inactive') {
      try { vbRecorder.stop(); } catch (e) { cleanupVoiceRecorder(); }
    } else {
      cleanupVoiceRecorder();
    }
  };

  window.vbFinishVoiceRecord = () => {
    vbRecCancelled = false;
    if (vbRecorder && vbRecorder.state !== 'inactive') {
      try { vbRecorder.stop(); } catch (e) { cleanupVoiceRecorder(); }
    } else {
      cleanupVoiceRecorder();
    }
  };

  window.vbHandleAudioFileFallback = async (input) => {
    const file = input?.files?.[0];
    if (input) input.value = '';
    const me = auth.currentUser;
    if (!file || !me || !window.actChatU) return;
    window.showToast('🎙️ Sending audio...');
    try {
      const up = await uploadBlobToCloudinary(file, file.name || 'voice.mp3');
      const cId = makeChatId(me.uid, window.actChatU);
      await addDoc(collection(db, `chats/${cId}/messages`), {
        sender: me.uid, mediaKind: 'audio', audioUrl: up.secure_url, audioDuration: 'Audio', timestamp: Date.now()
      });
    } catch (e) { window.showToast('❌ Audio send failed.'); }
  };

  window.vbToggleVoicePlayback = (url, btn) => {
    const wrap = btn.closest('.vb-voice-player');
    const fill = wrap?.querySelector('.vb-voice-prog-fill');
    if (vbActiveVoiceAudio && vbActiveVoiceBtn === btn && !vbActiveVoiceAudio.paused) {
      vbActiveVoiceAudio.pause();
      btn.innerHTML = '<i class="fa-solid fa-play"></i>';
      wrap?.classList.remove('playing');
      return;
    }
    if (vbActiveVoiceAudio) { try { vbActiveVoiceAudio.pause(); } catch (e) {} }
    if (vbActiveVoiceBtn) {
      vbActiveVoiceBtn.innerHTML = '<i class="fa-solid fa-play"></i>';
      vbActiveVoiceBtn.closest('.vb-voice-player')?.classList.remove('playing');
    }
    vbActiveVoiceAudio = new Audio(url);
    vbActiveVoiceBtn = btn;
    if (typeof window.vbStopAllMedia === 'function') window.vbStopAllMedia(vbActiveVoiceAudio, { keepMutedVideos: true });
    btn.innerHTML = '<i class="fa-solid fa-pause"></i>';
    wrap?.classList.add('playing');
    vbActiveVoiceAudio.ontimeupdate = () => {
      if (fill && vbActiveVoiceAudio.duration) {
        fill.style.width = Math.min(100, (vbActiveVoiceAudio.currentTime / vbActiveVoiceAudio.duration) * 100) + '%';
      }
    };
    vbActiveVoiceAudio.onended = () => {
      btn.innerHTML = '<i class="fa-solid fa-play"></i>';
      wrap?.classList.remove('playing');
      if (fill) fill.style.width = '0%';
    };
    vbActiveVoiceAudio.play().catch(() => {
      btn.innerHTML = '<i class="fa-solid fa-play"></i>';
      wrap?.classList.remove('playing');
    });
  };

  /* =========================================================
     UPDATE #6: ANTI-LAG SMOOTH VIDEO ENGINE
     (Bandwidth-First Playback + Max 3 Hardware Decoders + Stall Recovery)
     ========================================================= */
  if (window.vbVideoCache) {
    const origAttach = window.vbVideoCache.attachAndPlay.bind(window.vbVideoCache);
    const origPrefetch = window.vbVideoCache.prefetchSequence.bind(window.vbVideoCache);
    const origWarm = window.vbVideoCache.warmCacheBackground.bind(window.vbVideoCache);
    let deferredPrefetchTimer = null;

    const isSlowNet = () => {
      const c = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
      return !!(c && (c.saveData || c.effectiveType === '2g' || c.effectiveType === 'slow-2g'));
    };

    function enforceHardwareDecoderCap(activeVideo) {
      const allVids = Array.from(document.querySelectorAll('video.reel-video, video.post-media, video.home-reel-video'));
      let loadedCount = 0;
      const keepSet = new Set([activeVideo]);
      const activeSlide = activeVideo?.closest('.reel-item, .post-card');
      if (activeSlide?.nextElementSibling) {
        const nv = activeSlide.nextElementSibling.querySelector('video');
        if (nv) keepSet.add(nv);
      }
      allVids.forEach(v => {
        if (keepSet.has(v)) return;
        if (!v.paused) { try { v.pause(); } catch (e) {} }
        if (v.getAttribute('src')) {
          loadedCount++;
          if (loadedCount > 1) {
            if (v._vbCacheWarmTimer) { clearTimeout(v._vbCacheWarmTimer); v._vbCacheWarmTimer = null; }
            v.removeAttribute('src');
            v.dataset.vbAttachToken = '';
            try { v.load(); } catch (e) {}
          }
        }
      });
    }

    window.vbVideoCache.attachAndPlay = async (videoEl, rawUrl, opts = {}) => {
      if (!videoEl || !rawUrl) return;
      enforceHardwareDecoderCap(videoEl);
      const safeOpts = {
        ...opts,
        autoCacheDelayMs: isSlowNet() ? 999999 : Math.max(3200, Number(opts.autoCacheDelayMs || 0))
      };
      await origAttach(videoEl, rawUrl, safeOpts);

      if (!videoEl.dataset.vbStallGuard) {
        videoEl.dataset.vbStallGuard = '1';
        let stallTimer = null;
        const clearStall = () => { clearTimeout(stallTimer); stallTimer = null; };
        videoEl.addEventListener('waiting', () => {
          if (videoEl.paused || !navigator.onLine) return;
          clearStall();
          stallTimer = setTimeout(() => {
            if (!videoEl.paused && videoEl.readyState < 3 && navigator.onLine) {
              try {
                const ct = videoEl.currentTime || 0;
                videoEl.currentTime = ct + 0.05;
                videoEl.play().catch(() => {});
              } catch (e) {}
            }
          }, 4500);
        });
        ['playing', 'pause', 'ended', 'error'].forEach(ev => videoEl.addEventListener(ev, clearStall));
      }
    };

    window.vbVideoCache.prefetchSequence = (urls) => {
      clearTimeout(deferredPrefetchTimer);
      if (isSlowNet() || !Array.isArray(urls) || !urls.length) return;
      deferredPrefetchTimer = setTimeout(() => {
        if (!document.hidden) origPrefetch(urls.slice(0, 1));
      }, 1600);
    };

    window.vbVideoCache.warmCacheBackground = (rawUrl) => {
      if (isSlowNet()) return;
      origWarm(rawUrl);
    };
  }

  /* =========================================================
     LIVE 60s ONLINE PRESENCE & DEBOUNCED UNIVERSAL DOM WIRING
     ========================================================= */
  let vbPresenceIntervalV5 = null;
  let vbDomWireTimer = null;

  const vbV5Observer = new MutationObserver(() => {
    if (vbDomWireTimer) return;
    vbDomWireTimer = setTimeout(() => {
      vbDomWireTimer = null;
      wireAvatarAndNameHandlers();
      refreshAllAvatarRingsAndOnlineDots();
    }, 180);
  });
  vbV5Observer.observe(document.body, { childList: true, subtree: true });

  let _vbPresenceVisBound = false;
  onAuthStateChanged(auth, (user) => {
    if (vbPresenceIntervalV5) { clearInterval(vbPresenceIntervalV5); vbPresenceIntervalV5 = null; }
    if (!user) {
      if (vbActiveChatUnsubV5) { try { vbActiveChatUnsubV5(); } catch (e) {} vbActiveChatUnsubV5 = null; }
      cleanupVoiceRecorder();
      return;
    }

    const markPresence = (online) => {
      const uid = auth.currentUser?.uid;
      if (!uid) return;
      setDoc(doc(db, 'users', uid), {
        isOnline: !!online,
        lastActiveAt: Date.now()
      }, { merge: true }).catch(() => {});
    };

    markPresence(true);
    vbPresenceIntervalV5 = setInterval(() => {
      if (!document.hidden) markPresence(true);
    }, 60000);

    if (!_vbPresenceVisBound) {
      _vbPresenceVisBound = true;
      document.addEventListener('visibilitychange', () => markPresence(!document.hidden));
      window.addEventListener('pagehide', () => markPresence(false));
    }

    rebuildLiveStoriesFromMemory();
    setTimeout(rebuildLiveStoriesFromMemory, 2200);
  });
})();
