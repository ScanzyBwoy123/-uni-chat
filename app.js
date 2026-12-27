/* u n i chat — responsive Supabase frontend.
   Uses only schema objects confirmed in the repository source. */
(() => {
  "use strict";
  let passwordRecoveryPending = /(?:[?#&])type=recovery(?:&|$)/i.test(window.location.href);
  const SUPABASE_URL = "https://dchmgbhywyvprnhcjuma.supabase.co";
  const SUPABASE_KEY = "sb_publishable_Z7IAXc3Mcot4omAC6Al5EQ_7FR2vk99";
  const OFFLINE_USER_KEY = "unic-chat-offline-user";
  const db = window.supabase?.createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });
  const $ = id => document.getElementById(id);
  const state = {
  user: null,
  profile: null,
  people: [],
  conversations: [],
  conversation: null,
  partner: null,
  messageChannel: null,
  inboxChannel: null,
  statusChannel: null,
  statusTimer: null,
  loaded: new Set(),
  statusGroups: new Map(),
  activeStatuses: [],
  activeStatusIndex: 0,
  selectedFile: null,
  previewUrl: null,
  recorder: null,
  stream: null,
  chunks: [],
  replyTo: null,
  conversationType: 'direct',
  receipts: new Map(),
  statusColor: "#087f5b",
  avatarUrl: null,
presenceChannel: null,
presenceTimer: null,
onlineUsers: new Set()
};
  const callState = { id:null, type:null, partnerId:null, peer:null, stream:null, signals:null, status:null, incoming:null, offer:null, ice:[], accepted:false, muted:false, camera:true, timer:null, startedAt:null, incomingChannel:null, history:[] };
  const VAPID_PUBLIC_KEY = "BCKiDBhZsdtjkWRAoNZDYb-JCqRDu8v3xjWSueeAmHymIzeYbBqU3BSVoJ6-C8GBqoEpTVzNlR7-72Bu_-gKcUc";
  const ui = {
    auth:$("authView"), app:$("appView"), login:$("loginForm"), signup:$("signupForm"),
    authError:$("authError"), authMessage:$("authMessage"), people:$("peopleList"), messages:$("messages"),
    composer:$("composer"), message:$("messageInput"), send:$("sendBtn"), attach:$("attachBtn"),
    media:$("mediaInput"), voice:$("voiceRecordBtn"), statusList:$("statusList")
  };
  function toast(message){const node=document.createElement("div");node.className="toast";node.textContent=message;$("toastRegion").append(node);setTimeout(()=>node.remove(),3800);}
  function errorText(error){return error?.message||"Something went wrong. Please try again.";}
  function passwordPolicyError(password,email="",username=""){
    if(password.length<10)return "Use at least 10 characters.";
    if(!/[a-z]/.test(password)||!/[A-Z]/.test(password)||!/[0-9]/.test(password))return "Use uppercase and lowercase letters plus at least one number.";
    const normalized=password.toLowerCase();
    const common=["password","password123","1234567890","qwerty123","letmein123","welcome123","admin123","iloveyou","abc1234567","qwertyuiop"];
    if(common.includes(normalized))return "That password is too common. Choose a less predictable one.";
    const localPart=(email.split("@")[0]||"").toLowerCase();
    if(localPart.length>=4&&normalized.includes(localPart))return "Do not include your email name in your password.";
    if(username&&username.length>=4&&normalized.includes(username.toLowerCase()))return "Do not include your username in your password.";
    if(/(.)\\1{3,}/i.test(password)||/(?:0123|1234|2345|3456|4567|5678|6789|9876|8765|7654|6543|5432|4321|abcd|bcde|cdef|qwer|asdf)/i.test(password))return "Avoid repeated characters and predictable sequences.";
    return "";
  }
  function showAuthError(message){ui.authError.textContent=message;ui.authMessage.textContent="";}
  function showAuthMessage(message){ui.authMessage.textContent=message;ui.authError.textContent="";}
  function showLoginMode(){ui.login.classList.remove("hidden");ui.signup.classList.add("hidden");$("resetPasswordForm").classList.add("hidden");$("showLoginBtn").classList.add("active");$("showSignupBtn").classList.remove("active");$("authHeading").textContent="Welcome back.";$("authSubheading").textContent="Sign in to continue your conversations.";showAuthMessage("");showAuthError("");}
  function showSignupMode(){ui.signup.classList.remove("hidden");ui.login.classList.add("hidden");$("resetPasswordForm").classList.add("hidden");$("showSignupBtn").classList.add("active");$("showLoginBtn").classList.remove("active");$("authHeading").textContent="Find your people.";$("authSubheading").textContent="Create an account to get started.";showAuthMessage("");showAuthError("");}
  function showPasswordResetMode(){ui.login.classList.add("hidden");ui.signup.classList.add("hidden");$("resetPasswordForm").classList.remove("hidden");$("authHeading").textContent="Choose a new password";$("authSubheading").textContent="Enter a new password for your u n i chat account.";showAuthMessage("");showAuthError("");}
  function showSignedOut(){state.initializedUserId=null;ui.app.classList.add("hidden");$("mobileNav").classList.add("hidden");ui.auth.classList.remove("hidden");}
  function setComposerEnabled(on){ui.message.disabled=!on;ui.send.disabled=!on;ui.attach.disabled=!on;ui.media.disabled=!on;ui.voice.disabled=!on;}
  function cleanChannels(){
  [state.messageChannel,state.inboxChannel,state.statusChannel,state.presenceChannel,callState.incomingChannel].forEach(ch=>{
    if(ch)db.removeChannel(ch);
  });
  if(state.presenceTimer)clearInterval(state.presenceTimer);
  state.messageChannel=state.inboxChannel=state.statusChannel=state.presenceChannel=null;
  state.presenceTimer=null;
  state.onlineUsers.clear();
  callState.incomingChannel=null;
}
  function avatarUrl(path){if(!path)return null;const {data}=db.storage.from("unic-profile-pictures").getPublicUrl(path);return data?.publicUrl||null;}
  function setAvatar(path){const url=avatarUrl(path);state.avatarUrl=url;if(url){$("myProfileAvatar").src=url;$("myProfileAvatar").classList.remove("hidden");$("myProfileAvatarFallback").classList.add("hidden");}else{$("myProfileAvatar").classList.add("hidden");$("myProfileAvatarFallback").classList.remove("hidden");}}
  function setPartnerAvatar(path){const url=avatarUrl(path);if(url){$("partnerAvatar").src=url;$("partnerAvatar").classList.remove("hidden");$("partnerAvatarFallback").classList.add("hidden");}else{$("partnerAvatar").classList.add("hidden");$("partnerAvatarFallback").classList.remove("hidden");}}
  async function loadMyProfile(){
    let data,error;try{({data,error}=await db.from("unic_profiles").select("id,display_name,username,avatar_path,last_seen_at").eq("id",state.user.id).maybeSingle());}catch(e){error=e;}
    if(error){data=await loadOfflineProfile().catch(()=>null);if(!data)throw error;}
    state.profile=data||{id:state.user.id};if(data)saveOfflineProfile(state.profile).catch(()=>{});
    setAvatar(state.profile.avatar_path);$("profileNameInput").value=state.profile.display_name||"";$("profileUsernameInput").value=state.profile.username||"";$("profilePhotoStatus").textContent=state.profile.avatar_path?"Tap to add an update or change your photo":"Add a picture or share your first update";
  }
  async function loadPeople(){try{const {data,error}=await db.from("unic_profiles").select("id,display_name,username,avatar_path,last_seen_at").neq("id",state.user.id).order("display_name").limit(100);if(error)throw error;state.people=data||[];saveOfflinePeople(state.people).catch(()=>{});}catch(error){state.people=await loadOfflinePeople().catch(()=>[]);if(!state.people.length)throw error;}renderPeople();}
  async function loadConversations(){try{
    state.conversations=[];const {data:memberships,error}=await db.from("unic_conversation_members").select("conversation_id").eq("user_id",state.user.id);if(error)throw error;
    for(const membership of memberships||[]){
      const [{data:members,error:memberError},{data:conversation,error:conversationError}]=await Promise.all([db.from("unic_conversation_members").select("user_id,member_role").eq("conversation_id",membership.conversation_id),db.from("unic_conversations").select("id,conversation_type,title,group_avatar_path").eq("id",membership.conversation_id).maybeSingle()]);
      if(memberError||conversationError||!conversation)continue;let profile;
      if(conversation.conversation_type==="group")profile={id:"group:"+conversation.id,display_name:conversation.title||"Group chat",username:"Group · "+(members||[]).length+" members",avatar_path:conversation.group_avatar_path||null,isGroup:true,memberCount:(members||[]).length};
      else{const other=members?.find(m=>m.user_id!==state.user.id);if(!other)continue;profile=state.people.find(p=>p.id===other.user_id)||await fetchProfile(other.user_id);if(!profile)continue;}
      const {data:latest}=await db.from("unic_messages").select("*").eq("conversation_id",membership.conversation_id).eq("deleted_for_everyone",false).order("created_at",{ascending:false}).limit(1).maybeSingle();
      state.conversations.push({conversationId:membership.conversation_id,profile,lastMessage:latest,conversationType:conversation.conversation_type,memberCount:(members||[]).length});
    }
    state.conversations.sort((a,b)=>new Date(b.lastMessage?.created_at||0)-new Date(a.lastMessage?.created_at||0));renderPeople();saveOfflineConversations(state.conversations).catch(()=>{});
  }catch(error){const cached=await loadOfflineConversations().catch(()=>[]);if(!cached.length)throw error;state.conversations=cached;renderPeople();}}
  async function fetchProfile(id){try{const {data,error}=await db.from("unic_profiles").select("id,display_name,username,avatar_path,last_seen_at").eq("id",id).maybeSingle();if(error)throw error;if(data)saveOfflineProfile(data).catch(()=>{});return data;}catch(error){return loadOfflineProfile(id).catch(()=>null);}}
  function personCard(profile,conversation){const row=document.createElement("button");row.type="button";row.className="person-card"+(profile.isGroup?" group-person-card":"");row.dataset.person=profile.id;const path=avatarUrl(profile.avatar_path);if(path){const img=document.createElement("img");img.className="person-card-avatar";img.src=path;img.alt="";row.append(img);}else{const avatar=document.createElement("span");avatar.className="person-card-avatar-fallback";avatar.textContent=(profile.display_name||"U").slice(0,1).toUpperCase();row.append(avatar);}const detail=document.createElement("span");detail.className="person-details";const name=document.createElement("span");name.className="person-name-row";const strong=document.createElement("strong");strong.textContent=profile.display_name||"u n i chat member";name.append(strong);detail.append(name);const username=document.createElement("small");username.textContent=profile.isGroup?(profile.username||"Group chat"):(profile.username?"@"+profile.username:"Member");detail.append(username);const presence=document.createElement("small");
presence.className="person-presence";

if(profile.isGroup){presence.textContent=(profile.memberCount||conversation?.memberCount||0)+" participants";}else if(state.onlineUsers.has(profile.id)){
  presence.textContent="● Online";
  presence.classList.add("is-online");
}else if(profile.last_seen_at){
  presence.textContent="Last seen "+new Date(profile.last_seen_at).toLocaleString([], {dateStyle:"medium",timeStyle:"short"});
}else{
  presence.textContent="Offline";
}

detail.append(presence);if(conversation?.lastMessage){const preview=document.createElement("small");preview.className="person-preview";preview.textContent=(conversation.lastMessage.sender_id===state.user.id?"You: ":"")||(conversation.lastMessage.body||"Message");preview.textContent=(conversation.lastMessage.sender_id===state.user.id?"You: ":"")+(conversation.lastMessage.body||({voice:"Voice message",image:"Photo",video:"Video"}[conversation.lastMessage.message_type]||"Attachment"));detail.append(preview);}row.append(detail);const action=document.createElement("span");action.className="person-message-btn";action.textContent=conversation?"Open":"Message";row.append(action);row.addEventListener("click",()=>conversation?openConversation(conversation.conversationId,profile):startConversation(profile.id));return row;}
  function renderPeople(){const query=$("peopleSearch").value.trim().toLowerCase();ui.people.replaceChildren();const conversations=state.conversations.filter(c=>`${c.profile.display_name||""} ${c.profile.username||""}`.toLowerCase().includes(query));const used=new Set();conversations.forEach(c=>{ui.people.append(personCard(c.profile,c));used.add(c.profile.id);});const heading=document.createElement("div");heading.className="list-label";heading.textContent="DISCOVER PEOPLE";ui.people.append(heading);const people=state.people.filter(p=>!used.has(p.id)&&`${p.display_name||""} ${p.username||""}`.toLowerCase().includes(query));$("peopleCount").textContent=`${people.length} people`;if(!people.length&&!conversations.length){const empty=document.createElement("div");empty.className="empty-state";empty.textContent=query?"No people matched your search.":"No other members found yet.";ui.people.append(empty);}people.forEach(p=>ui.people.append(personCard(p,null)));}
  async function startConversation(otherId){try{const {data,error}=await db.rpc("start_unic_direct_conversation",{p_other_user_id:otherId});if(error)throw error;if(!data)throw new Error("No conversation was returned.");await loadConversations();const profile=state.people.find(p=>p.id===otherId)||await fetchProfile(otherId);await openConversation(data,profile);}catch(e){toast("Could not start conversation: "+errorText(e));}}
  async function openConversation(id,profile){state.conversation=id;loadChatWallpaper();state.partner=profile||await fetchProfileFromConversation(id);state.conversationType=state.partner?.isGroup?"group":"direct";state.loaded.clear();if(state.messageChannel)await db.removeChannel(state.messageChannel);$("chatEmptyState").classList.add("hidden");$("chatActive").classList.remove("hidden");$("chatPanel").classList.add("mobile-open");$("partnerName").textContent=state.partner?.display_name||"Private conversation";$("connectionStatus").textContent=state.conversationType==="group"?"Group conversation · "+(state.partner.memberCount||"multiple")+" members":"Private conversation";setPartnerAvatar(state.partner?.avatar_path);$("partnerAvatarFallback").textContent=(state.partner?.display_name||"U").slice(0,1).toUpperCase();$("groupSettingsBtn").classList.toggle("hidden",state.conversationType!=="group");$("audioCallMenuItem").classList.toggle("hidden",state.conversationType==="group");$("videoCallMenuItem").classList.toggle("hidden",state.conversationType==="group");setComposerEnabled(false);ui.messages.replaceChildren();const loading=document.createElement("div");loading.className="system-message";loading.textContent="Loading messages…";ui.messages.append(loading);await loadMessages();setComposerEnabled(true);if(navigator.onLine)subscribeMessages(id);$("messageInput").focus();renderPeople();}
  async function fetchProfileFromConversation(id){const {data:members}=await db.from("unic_conversation_members").select("user_id").eq("conversation_id",id);const other=members?.find(m=>m.user_id!==state.user.id);return other?fetchProfile(other.user_id):null;}
  async function loadMessages(){const {data,error}=await db.from("unic_messages").select("*").eq("conversation_id",state.conversation).eq("deleted_for_everyone",false).order("created_at",{ascending:true});if(error){const cached=await loadOfflineMessages(state.conversation).catch(()=>[]);ui.messages.replaceChildren();if(!cached.length){renderSystem("Offline · no saved messages for this chat yet.");return;}for(const m of cached)await renderMessage(m);renderSystem("Offline mode · saved messages");scrollBottom();return;}const {data:hidden}=await db.from("unic_message_user_hides").select("message_id").eq("user_id",state.user.id);const hiddenIds=new Set((hidden||[]).map(x=>x.message_id));const visible=(data||[]).filter(m=>!hiddenIds.has(m.id));const incoming=visible.filter(m=>m.sender_id!==state.user.id);if(incoming.length){const receipts=incoming.map(m=>({message_id:m.id,user_id:state.user.id,delivered_at:new Date().toISOString(),read_at:new Date().toISOString()}));const {error:receiptError}=await db.from("unic_message_receipts").upsert(receipts,{onConflict:"message_id,user_id",ignoreDuplicates:true});if(receiptError)console.warn("Read receipts could not be saved:",receiptError);}const sentIds=visible.filter(m=>m.sender_id===state.user.id).map(m=>m.id);state.receipts=new Map();if(sentIds.length){const {data:rr}=await db.from("unic_message_receipts").select("message_id,delivered_at,read_at").in("message_id",sentIds);for(const row of rr||[]){const cur=state.receipts.get(row.message_id)||{deliveredCount:0,readCount:0};if(row.delivered_at)cur.deliveredCount++;if(row.read_at)cur.readCount++;state.receipts.set(row.message_id,cur);}}ui.messages.replaceChildren();state.loaded.clear();if(!visible.length)renderSystem("Your conversation starts here.");for(const m of visible)await renderMessage(m);saveOfflineMessages(visible).catch(()=>{});scrollBottom();}
  function renderSystem(text){const el=document.createElement("div");el.className="system-message";el.textContent=text;ui.messages.append(el);}
   function startReply(message) {
  state.replyTo = message;

  const preview = $("replyPreview");
  const previewText = $("replyPreviewText");

  const text =
    message.body ||
    (message.message_type === "image" ? "📷 Photo" :
    message.message_type === "video" ? "🎥 Video" :
    message.message_type === "voice" ? "🎤 Voice message" :
    "Attachment");

  previewText.textContent = text;
  preview.classList.remove("hidden");
  ui.message.focus();
}

function cancelReply() {
  state.replyTo = null;
  $("replyPreview").classList.add("hidden");
  $("replyPreviewText").textContent = "";
}
  async function mediaSignedUrl(path){if(!path)return null;const {data,error}=await db.storage.from("unic-chat-media").createSignedUrl(path,3600);if(error)throw error;return data.signedUrl;}
   async function openImageViewer(path) {
  try {
    const { data, error } = await db.storage
      .from("unic-chat-media")
      .createSignedUrl(path, 3600);

    if (error) throw error;

    const viewer = document.createElement("div");
    viewer.className = "image-viewer";

    const header = document.createElement("div");
    header.className = "image-viewer-header";

    const close = document.createElement("button");
    close.textContent = "✕";
    close.className = "image-viewer-close";
    close.onclick = () => viewer.remove();

    const download = document.createElement("a");
    download.textContent = "⬇ Download";
    download.className = "image-viewer-download";
    download.href = data.signedUrl;
    download.target = "_blank";
    download.rel = "noopener";
    download.download = "u-ni-chat-photo";

    const image = document.createElement("img");
    image.src = data.signedUrl;
    image.alt = "Full-screen photo";

    header.append(close, download);
    viewer.append(header, image);
    document.body.append(viewer);
  } catch (error) {
    toast("Could not open photo: " + error.message);
  }
}
 async function renderMessage(message) {
  if (!message?.id || state.loaded.has(message.id)) return;
  state.loaded.add(message.id);
  const wrap = document.createElement("article");

wrap.className = "message " + (
  message.sender_id === state.user.id ? "sent" : "received"
);

if (message.forwarded_from_id) {
  const forwarded=document.createElement("small");
  forwarded.className="forwarded-label";
  forwarded.textContent="↗ Forwarded";
  wrap.append(forwarded);
}

if (message.reply_to_message_id) {
  const { data: original } = await db
    .from("unic_messages")
    .select("id, body, message_type, sender_id")
    .eq("id", message.reply_to_message_id)
    .eq("conversation_id", state.conversation)
    .maybeSingle();

  if (original) {
    const quote = document.createElement("div");
    quote.className = "reply-quote";

    const label = document.createElement("strong");
    label.textContent =
      original.sender_id === state.user.id
        ? "You"
        : "Replied message";

    const text = document.createElement("div");
    text.textContent =
      original.body ||
      ({
        image: "📷 Photo",
        video: "🎥 Video",
        voice: "🎤 Voice message"
      }[original.message_type] || "Attachment");

    quote.append(label, text);
    wrap.append(quote);
  }
}
  if (message.message_type === "voice" && message.attachment_path) {
    const audio = document.createElement("audio");
    audio.controls = true;
    try {
      audio.src = await mediaSignedUrl(message.attachment_path);
    } catch {
      audio.textContent = "Voice message unavailable";
    }
    wrap.append(audio);
  } else if (message.message_type === "file" && message.attachment_path) {
    const link=document.createElement("a");
    link.className="message-file-link";
    link.textContent="↧ "+(message.body||"Download file");
    link.target="_blank";
    link.rel="noopener noreferrer";
    link.download=message.body||"attachment";
    try{link.href=await mediaSignedUrl(message.attachment_path);}
    catch{link.textContent="File unavailable";}
    wrap.append(link);
  } else if (
    (message.message_type === "image" ||
     message.message_type === "video") &&
    message.attachment_path
  ) {
    try {
      const url = await mediaSignedUrl(message.attachment_path);
       if (message.message_type === "image") {
  const img = document.createElement("img");
  img.src = url;
  img.alt = "Shared image";
  img.style.cursor = "zoom-in";
  img.addEventListener("click", () => openImageViewer(message.attachment_path));
  wrap.append(img);
}
       else {
        const video = document.createElement("video");
        video.src = url;
        video.controls = true;
        video.playsInline = true;
        wrap.append(video);
      }
    } catch {
      const p = document.createElement("span");
      p.textContent = "Attachment unavailable";
      wrap.append(p);
    }
  } else {
    const body = document.createElement("div");
    body.textContent = message.body || "Attachment";
    wrap.append(body);
  }
  const time = document.createElement("small");
  time.className = "message-time";
  time.textContent = new Date(message.created_at).toLocaleTimeString(
    [],
    { hour: "2-digit", minute: "2-digit" }
  );
  const receipt=state.receipts.get(message.id);
  if(message.sender_id===state.user.id){
    const ticks=document.createElement("span");
    const totalRecipients=state.conversationType==="group"?Math.max(1,(state.partner?.memberCount||2)-1):1;
    const allRead=(receipt?.readCount||0)>=totalRecipients;
    const anyRead=(receipt?.readCount||0)>0;
    const allDelivered=(receipt?.deliveredCount||0)>=totalRecipients;
    ticks.className="message-receipt"+(allRead?" is-read":"");
    ticks.textContent=message._offlinePending?" ◷":allRead?" ✓✓":anyRead||allDelivered?" ✓✓":" ✓";
    if(message._offlinePending){ticks.classList.add("is-pending");ticks.title="Waiting for connection";}
    if(!message._offlinePending)ticks.title=state.conversationType==="group"
      ? "Read by "+(receipt?.readCount||0)+"/"+totalRecipients+" participants"
      : allRead?"Read":allDelivered?"Delivered":"Sent";
    time.append(ticks);
  }
  wrap.append(time);
  const reactionTray=document.createElement("div");
  reactionTray.className="message-reactions";
  const {data:reactionRows}=await db.from("unic_message_reactions").select("reaction,user_id").eq("message_id",message.id);
  const counts=new Map();
  for(const item of reactionRows||[]){const entry=counts.get(item.reaction)||{count:0,mine:false};entry.count++;entry.mine=entry.mine||item.user_id===state.user.id;counts.set(item.reaction,entry);}
  for(const [emoji,entry] of counts){const chip=document.createElement("button");chip.type="button";chip.className="reaction-chip"+(entry.mine?" mine":"");chip.textContent=emoji+" "+entry.count;chip.setAttribute("aria-label",emoji+" reaction, "+entry.count);chip.addEventListener("click",()=>toggleMessageReaction(message,emoji));reactionTray.append(chip);}
  if(counts.size)wrap.append(reactionTray);
  ui.messages.append(wrap);

  let holdTimer = null;
  let holdStart = null;
  let longPressed = false;
  const clearHold = () => {
    if (holdTimer) clearTimeout(holdTimer);
    holdTimer = null;
  };

  wrap.addEventListener("pointerdown", event => {
    if (event.target.closest("audio,video,button,a") || event.pointerType==="mouse" && event.button!==0) return;
    holdStart = { x: event.clientX, y: event.clientY };
    longPressed = false;
    clearHold();
    holdTimer = setTimeout(() => {
      longPressed = true;
      wrap.dataset.longPressed = "true";
      showReactionPicker(message, holdStart.x, holdStart.y);
      holdTimer = null;
    }, 500);
  });

  wrap.addEventListener("pointermove", event => {
    if (holdStart && Math.hypot(event.clientX - holdStart.x, event.clientY - holdStart.y) > 12) clearHold();
  });

  ["pointerup", "pointercancel", "pointerleave"].forEach(type => {
    wrap.addEventListener(type, () => {
      clearHold();
      holdStart = null;
    });
  });

  wrap.addEventListener("click", event => {
    if (wrap.dataset.longPressed === "true") {
      delete wrap.dataset.longPressed;
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);

  wrap.addEventListener("contextmenu", event => {
    event.preventDefault();
    showReactionPicker(message, event.clientX, event.clientY);
  });

  scrollBottom();
}
   function showReactionPicker(message, x, y) {
  document.getElementById("messageReactionPicker")?.remove();
  document.getElementById("messageActionMenu")?.remove();

  const picker = document.createElement("div");
  picker.id = "messageReactionPicker";
  picker.className = "message-reaction-picker";
  for (const emoji of ["❤️","😂","😮","😢","🙏","👍"]) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = emoji;
    button.setAttribute("aria-label", "React " + emoji);
    button.addEventListener("click", event => {
      event.stopPropagation();
      picker.remove();
      toggleMessageReaction(message, emoji);
    });
    picker.append(button);
  }
  const more = document.createElement("button");
  more.type = "button";
  more.className = "reaction-more";
  more.textContent = "⋯";
  more.setAttribute("aria-label", "More message actions");
  more.addEventListener("click", event => {
    event.stopPropagation();
    picker.remove();
    showMessageMenu(message, x, y);
  });
  picker.append(more);
  document.body.append(picker);

  const left = Math.max(8, Math.min(x - picker.offsetWidth / 2, window.innerWidth - picker.offsetWidth - 8));
  const top = Math.max(8, Math.min(y - picker.offsetHeight - 14, window.innerHeight - picker.offsetHeight - 8));
  picker.style.left = left + "px";
  picker.style.top = top + "px";

  setTimeout(() => {
    const close = event => {
      if (!picker.contains(event.target)) {
        picker.remove();
        document.removeEventListener("pointerdown", close);
      }
    };
    document.addEventListener("pointerdown", close);
  }, 0);
}

   function showMessageMenu(message, x, y) {
  document.getElementById("messageActionMenu")?.remove();

  const menu = document.createElement("div");
  menu.id = "messageActionMenu";
  menu.className = "message-action-menu";

  const addOption = (label, action, danger = false) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;

    if (danger) button.classList.add("danger");

    button.addEventListener("click", event => {
      event.stopPropagation();
      menu.remove();
      action();
    });

    menu.append(button);
  };

  addOption("↩ Reply", () => startReply(message));
  addOption("↗ Forward", () => openForwardModal(message));
  addOption("Delete for me", () => deleteMessageForMe(message));

  if (message.sender_id === state.user.id) {
    addOption("Delete for everyone", () => deleteMessageForEveryone(message), true);
  }

  document.body.append(menu);

  const left = Math.max(8, Math.min(x, window.innerWidth - menu.offsetWidth - 8));
  const top = Math.max(8, Math.min(y, window.innerHeight - menu.offsetHeight - 8));

  menu.style.left = left + "px";
  menu.style.top = top + "px";

  setTimeout(() => document.addEventListener("pointerdown", function closeMenu(event) {
    if (!menu.contains(event.target)) {
      menu.remove();
      document.removeEventListener("pointerdown", closeMenu);
    }
  }, { once: true }), 0);
}

async function toggleMessageReaction(message,emoji){
  const {data:existing,error:lookupError}=await db.from("unic_message_reactions").select("id").eq("message_id",message.id).eq("user_id",state.user.id).eq("reaction",emoji).maybeSingle();
  if(lookupError){toast("Could not update reaction: "+errorText(lookupError));return;}
  if(existing){const {error}=await db.from("unic_message_reactions").delete().eq("id",existing.id);if(error){toast(errorText(error));return;}}
  else{const {error}=await db.from("unic_message_reactions").insert({message_id:message.id,user_id:state.user.id,reaction:emoji});if(error){toast("Could not add reaction: "+errorText(error));return;}}
  await refreshMessages();
}
async function refreshMessages() {
  if (!state.conversation) return;
  state.loaded.clear();
  await loadMessages();
}

async function deleteMessageForMe(message) {
  const { error } = await db.from("unic_message_user_hides").insert({
    message_id: message.id,
    user_id: state.user.id
  });

  if (error && error.code !== "23505") {
    toast("Could not delete message: " + errorText(error));
    return;
  }

  await refreshMessages();
}

async function deleteMessageForEveryone(message) {
  if (message.sender_id !== state.user.id) return;

  if (!window.confirm("Delete this message for everyone?")) return;

  const { data, error } = await db.from("unic_messages")
 .update({
  deleted_for_everyone: true,
  body: null,
  attachment_path: null
})
    .eq("id", message.id)
    .eq("sender_id", state.user.id)
    .eq("deleted_for_everyone", false)
    .select("id")
    .maybeSingle();

  if (error || !data) {
    toast("Could not delete for everyone: " + (errorText(error) || "Permission denied."));
    return;
  }

  await refreshMessages();
  loadConversations().catch(() => {});
}
  function scrollBottom(){ui.messages.scrollTop=ui.messages.scrollHeight;}
  function subscribeMessages(id) {
  state.messageChannel = db.channel("private-chat-" + id)
    .on("postgres_changes", {
      event: "INSERT",
      schema: "public",
      table: "unic_messages",
      filter: "conversation_id=eq." + id
    }, payload => {
      if (state.conversation === id) {
        renderMessage(payload.new);
        loadConversations().catch(() => {});
      }
    })
    .on("postgres_changes", {
      event: "UPDATE",
      schema: "public",
      table: "unic_messages",
      filter: "conversation_id=eq." + id
    }, payload => {
      if (state.conversation === id && payload.new.deleted_for_everyone) {
        refreshMessages().catch(() => {});
        loadConversations().catch(() => {});
      }
    })
    .on("postgres_changes", {
      event: "INSERT",
      schema: "public",
      table: "unic_message_receipts"
    }, () => {
      if(state.conversation===id)refreshMessages().catch(()=>{});
    })
    .on("postgres_changes", {
      event: "INSERT",
      schema: "public",
      table: "unic_message_reactions"
    }, payload => {
      if(state.conversation===id && payload.new.user_id!==state.user.id)refreshMessages().catch(()=>{});
    })
    .on("postgres_changes", {
      event: "DELETE",
      schema: "public",
      table: "unic_message_reactions"
    }, payload => {
      if(state.conversation===id && payload.old.user_id!==state.user.id)refreshMessages().catch(()=>{});
    })
    .subscribe(status => {
      $("connectionStatus").textContent =
        status === "SUBSCRIBED" ? "Connected" :
        status === "CHANNEL_ERROR" ? "Connection problem" : "Connecting…";
    });
}
  async function sendTextMessage(body) {
  const m={id:crypto.randomUUID(),conversation_id:state.conversation,sender_id:state.user.id,body,message_type:"text",reply_to_message_id:state.replyTo?.id||null,created_at:new Date().toISOString(),deleted_for_everyone:false};
  if(!navigator.onLine){await queueOfflineMessage(m);cancelReply();renderMessage({...m,_offlinePending:true});toast("Saved on this device. It will send when you're online.");return;}
  const {data,error}=await db.from("unic_messages").insert(m).select().single();
  if(error){if(isNetworkError(error)){await queueOfflineMessage(m);cancelReply();renderMessage({...m,_offlinePending:true});toast("Connection lost. Message saved for automatic sending.");return;}throw error;}
  cancelReply();renderMessage(data);loadConversations().catch(()=>{});notifySend(data.id);
}
  async function notifySend(){console.info("Push delivery is not configured for this Supabase project yet.");}
  function attachmentMimeType(file){
    if(file?.type)return file.type;
    const ext=(file?.name||"").split(".").pop()?.toLowerCase();
    return ({
      pdf:"application/pdf",doc:"application/msword",
      docx:"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      xls:"application/vnd.ms-excel",
      xlsx:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      ppt:"application/vnd.ms-powerpoint",
      pptx:"application/vnd.openxmlformats-officedocument.presentationml.presentation",
      txt:"text/plain",csv:"text/csv",jpg:"image/jpeg",jpeg:"image/jpeg",
      png:"image/png",webp:"image/webp",gif:"image/gif",
      mp4:"video/mp4",webm:"video/webm",mov:"video/quicktime",
      m4a:"audio/mp4",ogg:"audio/ogg"
    })[ext]||"application/octet-stream";
  }
  async function sendAttachment(file,type){if(file.size>50*1024*1024)throw new Error("File must be smaller than 50 MB.");const ext=(file.name.split(".").pop()||"bin").toLowerCase();const path=`${state.conversation}/${state.user.id}/${crypto.randomUUID()}.${ext}`;const {error:uploadError}=await db.storage.from("unic-chat-media").upload(path,file,{contentType:attachmentMimeType(file),upsert:false});if(uploadError)throw uploadError;const {data,error}=await db.from("unic_messages").insert({conversation_id:state.conversation,sender_id:state.user.id,message_type:type,body:type==="file"?file.name:null,attachment_path:path}).select().single();if(error){await db.storage.from("unic-chat-media").remove([path]);throw error;}renderMessage(data);notifySend(data.id);}
  async function openOfflineDB(){return new Promise((resolve,reject)=>{const r=indexedDB.open("uni-chat-local",3);r.onupgradeneeded=()=>{const d=r.result;if(!d.objectStoreNames.contains("messages"))d.createObjectStore("messages",{keyPath:"cacheKey"});if(!d.objectStoreNames.contains("outbox"))d.createObjectStore("outbox",{keyPath:"id"});if(!d.objectStoreNames.contains("conversations"))d.createObjectStore("conversations",{keyPath:"cacheKey"});if(!d.objectStoreNames.contains("people"))d.createObjectStore("people",{keyPath:"cacheKey"});if(!d.objectStoreNames.contains("profiles"))d.createObjectStore("profiles",{keyPath:"cacheKey"});};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
  async function saveOfflineMessages(ms){if(!state.user||!state.conversation||!ms.length||!("indexedDB"in window))return;const d=await openOfflineDB();return new Promise((ok,no)=>{const t=d.transaction("messages","readwrite");ms.forEach(m=>t.objectStore("messages").put({cacheKey:state.user.id+":"+state.conversation+":"+m.id,userId:state.user.id,conversationId:state.conversation,message:m}));t.oncomplete=()=>{d.close();ok();};t.onerror=()=>{d.close();no(t.error);};});}
  async function loadOfflineMessages(cid){if(!state.user)return[];const d=await openOfflineDB();return new Promise((ok,no)=>{const t=d.transaction(["messages","outbox"],"readonly"),all=[];const a=t.objectStore("messages").getAll(),b=t.objectStore("outbox").getAll();a.onsuccess=()=>{for(const x of a.result||[])if(x.userId===state.user.id&&x.conversationId===cid)all.push(x.message);};b.onsuccess=()=>{for(const x of b.result||[])if(x.sender_id===state.user.id&&x.conversation_id===cid)all.push({...x,_offlinePending:true});};t.oncomplete=()=>{d.close();ok([...new Map(all.map(x=>[x.id,x])).values()].sort((x,y)=>new Date(x.created_at)-new Date(y.created_at)));};t.onerror=()=>{d.close();no(t.error);};});}
  async function queueOfflineMessage(m){const d=await openOfflineDB();return new Promise((ok,no)=>{const t=d.transaction("outbox","readwrite");t.objectStore("outbox").put(m);t.oncomplete=()=>{d.close();ok();};t.onerror=()=>{d.close();no(t.error);};});}
  async function removeQueuedMessage(id){const d=await openOfflineDB();return new Promise((ok,no)=>{const t=d.transaction("outbox","readwrite");t.objectStore("outbox").delete(id);t.oncomplete=()=>{d.close();ok();};t.onerror=()=>{d.close();no(t.error);};});}
  async function clearOfflineUserData(userId){
    if(!userId||!("indexedDB"in window))return;
    const d=await openOfflineDB();
    return new Promise((ok,no)=>{
      const names=["messages","outbox","conversations","people","profiles"];
      const t=d.transaction(names,"readwrite");
      for(const name of names){
        const store=t.objectStore(name),request=store.openCursor();
        request.onsuccess=()=>{
          const cursor=request.result;
          if(!cursor)return;
          const value=cursor.value||{};
          const belongs=name==="outbox"
            ? value.sender_id===userId
            : value.userId===userId&&typeof value.cacheKey==="string"&&value.cacheKey.startsWith(userId+":");
          if(belongs)cursor.delete();
          cursor.continue();
        };
      }
      t.oncomplete=()=>{d.close();ok();};
      t.onerror=()=>{d.close();no(t.error);};
      t.onabort=()=>{d.close();no(t.error||new Error("Offline cache cleanup was interrupted."));};
    });
  }
    async function cacheRows(storeName,rows,keyFn){if(!state.user||!("indexedDB"in window))return;const d=await openOfflineDB();return new Promise((ok,no)=>{const t=d.transaction(storeName,"readwrite"),s=t.objectStore(storeName);rows.forEach(row=>s.put({cacheKey:state.user.id+":"+keyFn(row),userId:state.user.id,value:row}));t.oncomplete=()=>{d.close();ok();};t.onerror=()=>{d.close();no(t.error);};});}
  async function readCachedRows(storeName){if(!state.user||!("indexedDB"in window))return[];const d=await openOfflineDB();return new Promise((ok,no)=>{const t=d.transaction(storeName,"readonly"),r=t.objectStore(storeName).getAll();r.onsuccess=()=>ok((r.result||[]).filter(x=>x.userId===state.user.id).map(x=>x.value));t.oncomplete=()=>d.close();t.onerror=()=>{d.close();no(t.error);};});}
  async function saveOfflineConversations(rows){return cacheRows("conversations",rows,x=>x.conversationId);}
  async function loadOfflineConversations(){return readCachedRows("conversations");}
  async function saveOfflinePeople(rows){return cacheRows("people",rows,x=>x.id);}
  async function loadOfflinePeople(){return readCachedRows("people");}
  async function saveOfflineProfile(profile){if(!state.user||!profile)return;const d=await openOfflineDB();return new Promise((ok,no)=>{const t=d.transaction("profiles","readwrite");t.objectStore("profiles").put({cacheKey:state.user.id+":profile:"+profile.id,userId:state.user.id,value:profile});t.oncomplete=()=>{d.close();ok();};t.onerror=()=>{d.close();no(t.error);};});}
  async function loadOfflineProfile(id=state.user?.id){if(!state.user||!id)return null;const d=await openOfflineDB();return new Promise((ok,no)=>{const t=d.transaction("profiles","readonly"),r=t.objectStore("profiles").get(state.user.id+":profile:"+id);r.onsuccess=()=>ok(r.result?.value||null);t.oncomplete=()=>d.close();t.onerror=()=>{d.close();no(t.error);};});}
function isNetworkError(e){return !navigator.onLine||e instanceof TypeError||/fetch|network|offline|connection|timeout/i.test(e?.message||"");}
  async function flushOfflineOutbox(){if(!state.user||!navigator.onLine)return;const d=await openOfflineDB();const rows=await new Promise((ok,no)=>{const t=d.transaction("outbox","readonly"),r=t.objectStore("outbox").getAll();r.onsuccess=()=>ok(r.result||[]);t.onerror=()=>no(t.error);});d.close();for(const m of rows){if(m.sender_id!==state.user.id)continue;const {error}=await db.from("unic_messages").upsert(m,{onConflict:"id",ignoreDuplicates:true});if(error){if(isNetworkError(error))break;console.error("Queued message rejected:",error);continue;}await removeQueuedMessage(m.id);if(state.conversation===m.conversation_id)await refreshMessages().catch(()=>{});loadConversations().catch(()=>{});}}
  function updateNetworkStatus(){if(!navigator.onLine){if($("connectionStatus"))$("connectionStatus").textContent="Offline · messages will send when connected";return;}if($("connectionStatus"))$("connectionStatus").textContent="Back online · syncing…";if(state.user){loadPeople().catch(()=>{});loadConversations().catch(()=>{});flushOfflineOutbox().then(()=>{if(state.conversation){if(!state.messageChannel)subscribeMessages(state.conversation);refreshMessages().catch(()=>{});}if($("connectionStatus"))$("connectionStatus").textContent="Connected";}).catch(e=>console.warn(e));}}
  async function loadStatuses(){
    if(!state.user)return;
    ui.statusList.replaceChildren();
    const {data:hiddenRows,error:hiddenError}=await db.from("unic_hidden_status_users").select("hidden_user_id").eq("hidden_by",state.user.id);
    if(hiddenError){ui.statusList.textContent="Unable to load hidden status settings: "+hiddenError.message;return;}
    const hiddenUsers=new Set((hiddenRows||[]).map(row=>row.hidden_user_id));
    const {data:statuses,error}=await db.from("unic_status_updates").select("id,user_id,status_type,text_content,media_path,background_color,created_at,expires_at").gt("expires_at",new Date().toISOString()).order("created_at",{ascending:false}).limit(100);
    if(error){ui.statusList.textContent="Unable to load updates: "+error.message;return;}
    const rows=(statuses||[]).filter(status=>status.user_id===state.user.id||!hiddenUsers.has(status.user_id));
    const ids=[...new Set(rows.map(s=>s.user_id))];
    const [{data:profiles},{data:views}]=await Promise.all([
      ids.length?db.from("unic_profiles").select("id,display_name,username,avatar_path").in("id",ids):Promise.resolve({data:[]}),
      rows.length?db.from("unic_status_views").select("status_id").eq("viewer_id",state.user.id).in("status_id",rows.map(s=>s.id)):Promise.resolve({data:[]})
    ]);
    const profileMap=new Map((profiles||[]).map(p=>[p.id,p]));
    const grouped=new Map();
    rows.forEach(s=>{if(!grouped.has(s.user_id))grouped.set(s.user_id,[]);grouped.get(s.user_id).push(s);});
    state.statusGroups=grouped;
    const viewed=new Set((views||[]).map(v=>v.status_id));
    const own=grouped.get(state.user.id)||[];
    const ownButton=$("myStatusViewBtn");
    ownButton.textContent=own.length?"View":"Add";
    $("profilePhotoStatus").textContent=own.length?own.length+" updates · "+new Date(own[0].created_at).toLocaleString():"Tap to share your first update";
    function makeRow(uid){
      const items=grouped.get(uid)||[];
      const profile=profileMap.get(uid)||{};
      const allViewed=items.every(s=>viewed.has(s.id));
      const row=document.createElement("button");
      row.type="button";row.className="status-item";
      const ring=document.createElement("span");ring.className="status-ring"+(allViewed?" viewed":"");
      const src=avatarUrl(profile.avatar_path);
      if(src){const img=document.createElement("img");img.src=src;img.alt="";ring.append(img);}
      else{const fallback=document.createElement("span");fallback.className="status-fallback";fallback.textContent=(profile.display_name||"U").slice(0,1).toUpperCase();ring.append(fallback);}
      const copy=document.createElement("span");copy.className="status-item-copy";
      const name=document.createElement("strong");name.textContent=profile.display_name||profile.username||"u n i chat member";
      const time=document.createElement("small");time.textContent=items.length?new Date(items[0].created_at).toLocaleString([],{hour:"2-digit",minute:"2-digit",month:"short",day:"numeric"}):"";
      copy.append(name,time);row.append(ring,copy);
      const count=document.createElement("small");count.className="status-count";count.textContent=items.length+" update"+(items.length===1?"":"s");row.append(count);
      row.addEventListener("click",()=>openStatusViewer(items,name.textContent));
      return row;
    }
    ui.statusList.replaceChildren();
    const recent=[...grouped.keys()].filter(id=>id!==state.user.id&&(grouped.get(id)||[]).some(s=>!viewed.has(s.id)));
    const seen=[...grouped.keys()].filter(id=>id!==state.user.id&&!recent.includes(id));
    function section(label,users){
      if(!users.length)return;
      const heading=document.createElement("div");heading.className="status-section-heading";heading.textContent=label;ui.statusList.append(heading);
      users.forEach(id=>ui.statusList.append(makeRow(id)));
    }
    section("RECENT UPDATES",recent);
    section("VIEWED UPDATES",seen);
    if(!recent.length&&!seen.length){
      const empty=document.createElement("div");empty.className="status-empty-state";
      empty.innerHTML='<span class="status-empty-icon">◉</span><strong>No updates from contacts</strong><small>Updates shared by other people will appear here. Your updates are available above.</small>';
      ui.statusList.append(empty);
    }
  }
  async function openStatusViewer(items,name){
    clearTimeout(state.statusTimer);
    state.activeStatuses=[...items].sort((a,b)=>new Date(a.created_at)-new Date(b.created_at));
    state.activeStatusIndex=0;
    $("statusViewer").classList.remove("hidden");
    $("statusViewerName").textContent=name;
    await renderStatus();
  }
  function setupStatusViewerSwipe(){
    const panel=$("statusViewerViews"),handle=$("statusViewerHandle"),viewer=$("statusViewer");
    if(panel.dataset.swipeReady)return;
    panel.dataset.swipeReady="true";
    let startY=0,startX=0,startTarget=null,viewerStartY=0,viewerStartX=0;
    panel.addEventListener("touchstart",e=>{
      if(!e.touches.length)return;
      startY=e.touches[0].clientY;startX=e.touches[0].clientX;startTarget=e.target;
    },{passive:true});
    panel.addEventListener("touchend",e=>{
      if(!e.changedTouches.length)return;
      const dy=startY-e.changedTouches[0].clientY,dx=startX-e.changedTouches[0].clientX;
      if(Math.abs(dy)<30||Math.abs(dy)<Math.abs(dx)*1.2)return;
      if(dy>0){panel.classList.add("expanded");}
      else if(startTarget===handle||handle.contains(startTarget)||startTarget===panel.querySelector("strong")){panel.classList.remove("expanded");}
    },{passive:true});
    viewer.addEventListener("touchstart",e=>{if(!e.touches.length)return;viewerStartY=e.touches[0].clientY;viewerStartX=e.touches[0].clientX;},{passive:true});
    viewer.addEventListener("touchend",e=>{if(!e.changedTouches.length)return;const dy=viewerStartY-e.changedTouches[0].clientY,dx=viewerStartX-e.changedTouches[0].clientX;if(dy>45&&Math.abs(dy)>Math.abs(dx)*1.2)panel.classList.add("expanded");},{passive:true});
    handle.addEventListener("click",e=>{e.stopPropagation();panel.classList.toggle("expanded");});
    handle.setAttribute("role","button");
    handle.setAttribute("tabindex","0");
    handle.setAttribute("aria-label","Swipe up to see who viewed your status");
    handle.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();panel.classList.toggle("expanded");}});
  }
  async function loadStatusViewers(item){
    const panel=$("statusViewerViews"),list=$("statusViewerViewList"),likeList=$("statusViewerLikeList");
    const likeButton=$("statusLikeBtn");
    setupStatusViewerSwipe();
    panel.classList.remove("expanded");
    panel.classList.remove("hidden");
    list.replaceChildren();
    likeList.replaceChildren();
    likeButton.classList.toggle("hidden",item.user_id===state.user.id);
    $("statusHideBtn").classList.toggle("hidden",item.user_id===state.user.id);
    likeButton.disabled=true;
    const [{data:likes,error:likesError},{data:views,error:viewsError}]=await Promise.all([
      db.from("unic_status_likes").select("liker_id,created_at").eq("status_id",item.id).order("created_at",{ascending:false}),
      item.user_id===state.user.id
        ?db.from("unic_status_views").select("viewer_id,viewed_at").eq("status_id",item.id).order("viewed_at",{ascending:false})
        :Promise.resolve({data:[],error:null})
    ]);
    if(likesError)console.warn("Status likes:",likesError);
    if(viewsError)console.warn("Status views:",viewsError);
    const likeRows=likes||[],viewRows=views||[];
    const liked=likeRows.some(row=>row.liker_id===state.user.id);
    likeButton.textContent=(liked?"♥ Liked":"♡ Like")+(likeRows.length?" · "+likeRows.length:"");
    likeButton.classList.toggle("is-liked",liked);
    likeButton.disabled=false;
    $("statusViewerLikeHeading").textContent="Likes";
    if(item.user_id!==state.user.id)return;
    const ids=[...new Set([...viewRows.map(v=>v.viewer_id),...likeRows.map(v=>v.liker_id)])];
    let map=new Map();
    if(ids.length){
      const {data:profiles,error}=await db.from("unic_profiles").select("id,display_name,username,avatar_path").in("id",ids);
      if(error)console.warn("Status engagement profiles:",error);
      map=new Map((profiles||[]).map(p=>[p.id,p]));
    }
    function addPerson(list,userId,time){
      const p=map.get(userId)||{},row=document.createElement("div");row.className="status-viewer-person";
      const identity=document.createElement("span");identity.className="status-viewer-identity";
      const src=avatarUrl(p.avatar_path);
      if(src){const img=document.createElement("img");img.src=src;img.alt="";identity.append(img);}
      else{const fallback=document.createElement("span");fallback.className="status-viewer-avatar-fallback";fallback.textContent=(p.display_name||"U").slice(0,1).toUpperCase();identity.append(fallback);}
      const name=document.createElement("span");name.textContent=p.display_name||p.username||"User";identity.append(name);
      const stamp=document.createElement("small");stamp.textContent=time?new Date(time).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"}):"";
      row.append(identity,stamp);list.append(row);
    }
    if(!viewRows.length){const empty=document.createElement("small");empty.className="status-viewers-empty";empty.textContent="No views yet";list.append(empty);}
    else viewRows.forEach(view=>addPerson(list,view.viewer_id,view.viewed_at));
    if(!likeRows.length){const empty=document.createElement("small");empty.className="status-viewers-empty";empty.textContent="No likes yet";likeList.append(empty);}
    else likeRows.forEach(like=>addPerson(likeList,like.liker_id,like.created_at));
  }
  function closeStatusOptionsMenu(){
    document.getElementById("statusViewerOptionsMenu")?.remove();
  }
  function openStatusOptionsMenu(){
    closeStatusOptionsMenu();
    const item=state.activeStatuses[state.activeStatusIndex];
    if(!item)return;
    const menu=document.createElement("div");
    menu.id="statusViewerOptionsMenu";
    menu.className="status-viewer-options-menu";
    const addOption=(label,action,danger=false)=>{
      const button=document.createElement("button");
      button.type="button";button.textContent=label;
      if(danger)button.classList.add("danger");
      button.addEventListener("click",async()=>{closeStatusOptionsMenu();await action();});
      menu.append(button);
    };
    if(item.user_id!==state.user.id){
      addOption("Hide statuses",hideCurrentStatusUser);
    }else{
      addOption("Delete status",deleteCurrentStatus,true);
    }
    addOption("Hidden statuses",openHiddenStatusesManager);
    document.body.append(menu);
    const rect=$("statusViewerMore").getBoundingClientRect();
    menu.style.top=Math.min(window.innerHeight-12,rect.bottom+6)+"px";
    menu.style.right=Math.max(12,window.innerWidth-rect.right)+"px";
    const outside=e=>{if(!menu.contains(e.target)&&e.target!==$("statusViewerMore")){closeStatusOptionsMenu();document.removeEventListener("pointerdown",outside,true);}};
    setTimeout(()=>document.addEventListener("pointerdown",outside,true),0);
  }
  async function hideCurrentStatusUser(){
    const item=state.activeStatuses[state.activeStatusIndex];
    if(!item||item.user_id===state.user.id)return;
    if(!window.confirm("Hide all current and future statuses from this person until you unhide them?"))return;
    try{
      const {error}=await db.from("unic_hidden_status_users").insert({hidden_by:state.user.id,hidden_user_id:item.user_id});
      if(error&&error.code!=="23505")throw error;
      closeStatusViewer();
      await loadStatuses();
      toast("This person's statuses are now hidden.");
    }catch(error){
      console.error("Hide status user failed:",error);
      toast("Could not hide statuses: "+errorText(error));
    }
  }
  async function openHiddenStatusesManager(){
    try{
      const {data,error}=await db.from("unic_hidden_status_users").select("hidden_user_id,created_at").eq("hidden_by",state.user.id).order("created_at",{ascending:false});
      if(error)throw error;
      const overlay=document.createElement("div");
      overlay.className="status-hidden-manager";
      const panel=document.createElement("section");
      panel.className="status-hidden-panel";
      const header=document.createElement("header");
      const heading=document.createElement("strong");heading.textContent="Hidden statuses";
      const close=document.createElement("button");close.type="button";close.textContent="✕";close.setAttribute("aria-label","Close");
      close.addEventListener("click",()=>overlay.remove());
      header.append(heading,close);panel.append(header);
      const list=document.createElement("div");list.className="status-hidden-list";panel.append(list);
      overlay.append(panel);
      overlay.addEventListener("click",e=>{if(e.target===overlay)overlay.remove();});
      document.body.append(overlay);
      if(!data?.length){const empty=document.createElement("p");empty.textContent="You have not hidden anyone's statuses.";list.append(empty);return;}
      for(const entry of data){
        const {data:profile}=await db.from("unic_profiles").select("display_name,username,avatar_path").eq("id",entry.hidden_user_id).maybeSingle();
        const row=document.createElement("div");row.className="status-hidden-row";
        const name=document.createElement("span");name.textContent=profile?.display_name||profile?.username||"u n i chat member";
        const unhide=document.createElement("button");unhide.type="button";unhide.textContent="Unhide";
        unhide.addEventListener("click",async()=>{
          unhide.disabled=true;
          try{
            const {error:removeError}=await db.from("unic_hidden_status_users").delete().eq("hidden_by",state.user.id).eq("hidden_user_id",entry.hidden_user_id);
            if(removeError)throw removeError;
            row.remove();await loadStatuses();toast("Statuses are visible again.");
            if(!list.children.length){const empty=document.createElement("p");empty.textContent="You have not hidden anyone's statuses.";list.append(empty);}
          }catch(err){unhide.disabled=false;toast("Could not unhide statuses: "+errorText(err));}
        });
        row.append(name,unhide);list.append(row);
      }
    }catch(error){
      console.error("Hidden statuses could not be loaded:",error);
      toast("Could not open hidden statuses: "+errorText(error));
    }
  }
  async function deleteCurrentStatus(){
    const item=state.activeStatuses[state.activeStatusIndex];
    if(!item||item.user_id!==state.user.id){toast("You can only delete your own status.");return;}
    if(!window.confirm("Delete this status? This cannot be undone."))return;
    const button=$("statusViewerMore");button.disabled=true;
    try{
      const {data,error}=await db.from("unic_status_updates").delete().eq("id",item.id).eq("user_id",state.user.id).select("id,media_path").maybeSingle();
      if(error)throw error;
      if(!data)throw new Error("Status was not deleted. Check your connection and try again.");
      if(data.media_path){
        const {error:storageError}=await db.storage.from("unic-status-media").remove([data.media_path]);
        if(storageError)console.warn("Deleted status media cleanup failed:",storageError);
      }
      state.activeStatuses.splice(state.activeStatusIndex,1);
      await loadStatuses();
      if(state.activeStatuses.length){
        state.activeStatusIndex=Math.min(state.activeStatusIndex,state.activeStatuses.length-1);
        await renderStatus();
      }else closeStatusViewer();
      toast("Your status was deleted.");
    }catch(error){
      console.error("Status deletion failed:",error);
      toast("Could not delete status: "+errorText(error));
    }finally{button.disabled=false;}
  }
  async function toggleStatusLike(){
    const item=state.activeStatuses[state.activeStatusIndex],button=$("statusLikeBtn");
    if(!item||item.user_id===state.user.id||button.disabled)return;
    button.disabled=true;
    try{
      const {data:existing,error:readError}=await db.from("unic_status_likes").select("status_id").eq("status_id",item.id).eq("liker_id",state.user.id).maybeSingle();
      if(readError)throw readError;
      if(existing){
        const {error}=await db.from("unic_status_likes").delete().eq("status_id",item.id).eq("liker_id",state.user.id);
        if(error)throw error;
      }else{
        const {error}=await db.from("unic_status_likes").insert({status_id:item.id,liker_id:state.user.id});
        if(error)throw error;
      }
      await loadStatusViewers(item);
    }catch(error){
      console.error("Status like failed:",error);
      toast("Could not update your like: "+errorText(error));
      button.disabled=false;
    }
  }
  let statusHoldTimer=null,statusHoldActive=false,statusRemaining=0,statusTimerStartedAt=0;
  function pauseStatusPlayback(){
    if($("statusViewer").classList.contains("hidden"))return;
    statusHoldActive=true;
    if(state.statusTimer){clearTimeout(state.statusTimer);state.statusTimer=null;statusRemaining=Math.max(0,statusRemaining-(Date.now()-statusTimerStartedAt));}
    $("statusViewerContent").querySelectorAll("video,audio").forEach(media=>media.pause());
    $("statusViewer").classList.add("status-paused");
  }
  function resumeStatusPlayback(){
    if(!statusHoldActive)return;
    statusHoldActive=false;$("statusViewer").classList.remove("status-paused");
    $("statusViewerContent").querySelectorAll("video,audio").forEach(media=>{
      if(media.tagName==="VIDEO"||media.closest(".status-audio-card")?.querySelector(".status-audio-play")?.textContent==="Ⅱ")media.play().catch(()=>{});
    });
    if(statusRemaining>0){statusTimerStartedAt=Date.now();state.statusTimer=setTimeout(()=>advanceStatus(1),statusRemaining);
      const fill=$("statusViewerProgress").children[state.activeStatusIndex]?.querySelector("i");
      if(fill){fill.style.transition="width "+statusRemaining+"ms linear";fill.style.width="100%";}
    }
  }
  async function renderStatus(){
    clearTimeout(state.statusTimer);statusRemaining=0;statusHoldActive=false;$("statusViewer").classList.remove("status-paused");
    const item=state.activeStatuses[state.activeStatusIndex];if(!item)return;
    const content=$("statusViewerContent");content.replaceChildren();
    content.style.background=item.status_type==="text"?(item.background_color||"#087f5b"):"#111";$("statusViewer").dataset.statusType=item.status_type;
    const own=item.user_id===state.user.id;
    const profile=own?state.profile:(await db.from("unic_profiles").select("display_name,username,avatar_path").eq("id",item.user_id).maybeSingle()).data;
    const displayName=own?"Me":(profile?.display_name||profile?.username||"Status");
    $("statusViewerName").textContent=displayName;
    const created=new Date(item.created_at),now=new Date(),sameDay=created.toDateString()===now.toDateString(),yesterday=new Date(now);yesterday.setDate(now.getDate()-1);const dateLabel=sameDay?"today":created.toDateString()===yesterday.toDateString()?"yesterday":created.toLocaleDateString();$("statusViewerTime").textContent=dateLabel+", "+created.toLocaleTimeString([],{hour:"numeric",minute:"2-digit"});
    const avatar=$("statusViewerAvatar"),fallback=$("statusViewerAvatarFallback"),url=avatarUrl(profile?.avatar_path);
    if(url){avatar.src=url;avatar.classList.remove("hidden");fallback.classList.add("hidden");}
    else{avatar.classList.add("hidden");fallback.textContent=(displayName||"U").slice(0,1).toUpperCase();fallback.classList.remove("hidden");}
    const progress=$("statusViewerProgress");progress.replaceChildren();
    state.activeStatuses.forEach((s,i)=>{
      const track=document.createElement("span");track.className="status-progress-track";
      const fill=document.createElement("i");fill.className="status-progress-fill";
      if(i<state.activeStatusIndex)fill.style.width="100%";
      track.append(fill);progress.append(track);
    });
    if(item.status_type==="text"){
      const text=document.createElement("div");text.className="status-text-content";text.textContent=item.text_content||"";content.append(text);
    }else{
      try{
        const {data,error}=await db.storage.from("unic-status-media").createSignedUrl(item.media_path,3600);if(error)throw error;
        if(item.status_type==="image"){
          const img=document.createElement("img");img.src=data.signedUrl;img.alt="Status photo";content.append(img);
        }else if(item.status_type==="audio"){
          const card=document.createElement("div");card.className="status-audio-card";const ownerAvatar=document.createElement("div");ownerAvatar.className="status-audio-owner";if(url){const ownerImg=document.createElement("img");ownerImg.src=url;ownerImg.alt="";ownerAvatar.append(ownerImg);}else ownerAvatar.textContent=(displayName||"U").slice(0,1).toUpperCase();
          const play=document.createElement("button");play.type="button";play.className="status-audio-play";play.textContent="▶";
          const waveform=document.createElement("div");waveform.className="status-audio-wave";waveform.setAttribute("aria-label","Voice status audio waveform");
          for(let n=0;n<34;n++){const bar=document.createElement("i");bar.style.height=(7+((n*17)%23))+"px";waveform.append(bar);}
          const time=document.createElement("span");time.className="status-audio-time";time.textContent="0:00";
          const audio=document.createElement("audio");audio.src=data.signedUrl;audio.preload="metadata";
          audio.addEventListener("loadedmetadata",()=>{time.textContent=formatAudioTime(audio.duration);});
          audio.addEventListener("timeupdate",()=>{time.textContent=formatAudioTime(audio.currentTime);});
          audio.addEventListener("ended",()=>{play.textContent="▶";advanceStatus(1);},{once:true});
          audio.addEventListener("error",()=>{play.textContent="▶";toast("This voice status could not be loaded. Please try again.");},{once:true});
          const toggleAudio=async()=>{if(audio.paused){try{await audio.play();play.textContent="Ⅱ";}catch(e){play.textContent="▶";toast("Could not play this voice status. Tap play to try again.");}}else{audio.pause();play.textContent="▶";}};
          play.addEventListener("click",e=>{e.stopPropagation();toggleAudio();});
          card.addEventListener("click",e=>{if(!e.target.closest("button"))toggleAudio();});
          card.append(ownerAvatar,play,waveform,time,audio);content.append(card);
        }else{
          const video=document.createElement("video");video.src=data.signedUrl;video.autoplay=true;video.playsInline=true;video.muted=false;video.controls=false;content.append(video);
          video.addEventListener("ended",()=>advanceStatus(1),{once:true});
        }
      }catch(e){content.textContent="Unable to load this update.";}
    }
    if(item.text_content&&item.status_type!=="text"){const cap=document.createElement("p");cap.className="status-media-caption";cap.textContent=item.text_content;content.append(cap);}
    $("statusViewCountBtn").classList.toggle("hidden",!own);
    $("statusShareBtn").classList.remove("hidden");
    if(own){
      const {count,error}=await db.from("unic_status_views").select("*",{count:"exact",head:true}).eq("status_id",item.id);
      $("statusViewCount").textContent=error?"0":String(count||0);
    }
    if(!own){
      const {error}=await db.from("unic_status_views").upsert({status_id:item.id,viewer_id:state.user.id},{onConflict:"status_id,viewer_id",ignoreDuplicates:true});
      if(error&&error.code!=="23505")console.warn(error);
    }
    await loadStatusViewers(item);
    const duration=item.status_type==="video"||item.status_type==="audio"?0:5000;
    if(duration){
      const fill=progress.children[state.activeStatusIndex]?.querySelector("i");
      requestAnimationFrame(()=>{if(fill){fill.style.transition="width "+duration+"ms linear";fill.style.width="100%";}});
      statusRemaining=duration;statusTimerStartedAt=Date.now();state.statusTimer=setTimeout(()=>advanceStatus(1),duration);
    }
  }
  function formatAudioTime(seconds){if(!Number.isFinite(seconds))return "0:00";const n=Math.floor(seconds);return Math.floor(n/60)+":"+String(n%60).padStart(2,"0");}
  async function advanceStatus(direction){
    clearTimeout(state.statusTimer);statusRemaining=0;
    const next=state.activeStatusIndex+direction;
    if(next<0){closeStatusViewer();return;}
    if(next>=state.activeStatuses.length){closeStatusViewer();return;}
    state.activeStatusIndex=next;await renderStatus();
  }
  function closeStatusViewer(){
    closeStatusOptionsMenu();
    clearTimeout(state.statusTimer);state.statusTimer=null;statusRemaining=0;statusHoldActive=false;clearTimeout(statusHoldTimer);$("statusViewer").classList.remove("status-paused");
    $("statusViewerContent").querySelectorAll("video,audio").forEach(media=>media.pause());
    $("statusViewer").classList.add("hidden");$("statusViewerContent").replaceChildren();
    $("statusViewerViews").classList.remove("expanded");
  }
  async function shareCurrentStatus(){
    const item=state.activeStatuses[state.activeStatusIndex];if(!item)return;
    const url=location.href.split("#")[0];
    try{if(navigator.share)await navigator.share({title:"Status on u n i chat",text:"View this update on u n i chat",url});else if(navigator.clipboard){await navigator.clipboard.writeText(url);toast("Link copied.");}else toast("Sharing is not available in this browser.");}
    catch(e){if(e.name!=="AbortError")toast("Could not share this update.");}
  }
  function openActionSheet(){$("actionSheet").classList.remove("hidden");}
  function closeActionSheet(){$("actionSheet").classList.add("hidden");}
  function openStatusComposer(){$("statusComposer").classList.remove("hidden");$("statusChoiceView").classList.remove("hidden");$("textStatusEditor").classList.add("hidden");$("mediaStatusEditor").classList.add("hidden");$("voiceStatusEditor").classList.add("hidden");}
  function closeStatusComposer(){$("statusComposer").classList.add("hidden");state.selectedFile=null;if(state.previewUrl)URL.revokeObjectURL(state.previewUrl);state.previewUrl=null;$("statusMediaInput").value="";$("voiceStatusPreview").removeAttribute("src");$("voiceStatusPreview").load();$("voiceStatusPreview").classList.add("hidden");}
  async function postTextStatus(){const text=$("textStatusInput").value.trim();if(!text){toast("Write something before posting.");return;}const btn=$("postTextStatus");btn.disabled=true;try{const {error}=await db.from("unic_status_updates").insert({user_id:state.user.id,status_type:"text",text_content:text,background_color:state.statusColor,expires_at:new Date(Date.now()+86400000).toISOString()});if(error)throw error;$("textStatusInput").value="";closeStatusComposer();await loadStatuses();toast("Your status has been shared.");}catch(e){toast("Could not post status: "+errorText(e));}finally{btn.disabled=false;}}
  async function postMediaStatus(){
    const file=state.selectedFile;if(!file){toast("Choose a photo, video or voice note first.");return;}
    const audio=file.type.startsWith("audio/"),video=file.type.startsWith("video/");
    const type=audio?"audio":video?"video":"image";
    const fallbackExt=audio?"webm":video?"mp4":"jpg";
    const ext=(file.name.split(".").pop()||fallbackExt).toLowerCase();
    const path=`${state.user.id}/${Date.now()}-${crypto.randomUUID()}.${ext}`;
    const btn=$("postMediaStatus");btn.disabled=true;let uploaded=false;
    try{
      const {error}=await db.storage.from("unic-status-media").upload(path,file,{contentType:file.type||"application/octet-stream",upsert:false});if(error)throw error;uploaded=true;
      const {error:insertError}=await db.from("unic_status_updates").insert({user_id:state.user.id,status_type:type,media_path:path,text_content:$("mediaStatusCaption").value.trim()||null,expires_at:new Date(Date.now()+86400000).toISOString()});if(insertError)throw insertError;
      closeStatusComposer();await loadStatuses();toast("Your update has been shared.");
    }catch(e){if(uploaded)await db.storage.from("unic-status-media").remove([path]);toast("Could not share update: "+errorText(e));}
    finally{btn.disabled=false;}
  }
  async function uploadProfilePhoto(file){if(!file||!state.user)return;if(!file.type.startsWith("image/")){toast("Choose an image file.");return;}if(file.size>10*1024*1024){toast("Profile photo must be smaller than 10 MB.");return;}const ext=(file.name.split(".").pop()||"jpg").toLowerCase();const path=`${state.user.id}/${crypto.randomUUID()}.${ext}`;try{const {error:upError}=await db.storage.from("unic-profile-pictures").upload(path,file,{contentType:file.type,upsert:false});if(upError)throw upError;const old=state.profile?.avatar_path;const {error}=await db.from("unic_profiles").update({avatar_path:path}).eq("id",state.user.id);if(error){await db.storage.from("unic-profile-pictures").remove([path]);throw error;}state.profile.avatar_path=path;setAvatar(path);$("profilePhotoStatus").textContent="Tap to add an update or change your photo";if(old)db.storage.from("unic-profile-pictures").remove([old]).then(()=>{});toast("Profile picture updated. No status was created.");}catch(e){toast("Could not update profile picture: "+errorText(e));}}
  async function saveProfile(){const name=$("profileNameInput").value.trim();const username=$("profileUsernameInput").value.trim().toLowerCase();if(!name||name.length>40){toast("Display name must be between 1 and 40 characters.");return;}if(!/^[a-zA-Z0-9_]{3,20}$/.test(username)){toast("Username must be 3–20 characters using letters, numbers or underscores.");return;}const button=$("saveProfileBtn");button.disabled=true;button.textContent="Saving…";try{const {data,error}=await db.from("unic_profiles").update({display_name:name,username}).eq("id",state.user.id).select("id,display_name,username,avatar_path,last_seen_at").maybeSingle();if(error){if(error.code==="23505")throw new Error("That username is already taken. Choose another one.");throw error;}if(!data)throw new Error("Your profile could not be found. Sign out and sign in again.");state.profile=data;setAvatar(data.avatar_path);await loadPeople();await loadConversations();toast("Your profile has been restored.");$("profileModal").classList.add("hidden");}catch(e){toast("Could not save profile: "+errorText(e));}finally{button.disabled=false;button.textContent="Save profile";}}
  let voiceDraftBlob=null,voiceDraftUrl=null,voiceStartedAt=0,voiceTimerInterval=null,discardVoiceOnStop=false;
  function formatVoiceTime(ms){const seconds=Math.floor(ms/1000);return Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0");}
  function showVoiceComposer(){ui.attach.classList.add("hidden");ui.message.classList.add("hidden");ui.voice.classList.add("hidden");$("voiceComposerPanel").classList.remove("hidden");}
  function resetVoiceComposer(){if(voiceTimerInterval){clearInterval(voiceTimerInterval);voiceTimerInterval=null;}if(voiceDraftUrl){URL.revokeObjectURL(voiceDraftUrl);voiceDraftUrl=null;}voiceDraftBlob=null;discardVoiceOnStop=false;$("voiceDraftPreview").pause();$("voiceDraftPreview").removeAttribute("src");$("voiceDraftPreview").classList.add("hidden");$("voiceRecordTimer").textContent="0:00";$("voiceComposerPanel").classList.add("hidden");ui.attach.classList.remove("hidden");ui.message.classList.remove("hidden");ui.voice.classList.remove("hidden","recording");ui.send.disabled=!state.conversation;}
  async function startVoiceRecording(){if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){toast("Voice recording is not supported in this browser.");return;}if(!state.conversation)return;try{state.stream=await navigator.mediaDevices.getUserMedia({audio:true});const types=["audio/webm;codecs=opus","audio/webm","audio/mp4","audio/ogg;codecs=opus"];const mime=types.find(t=>MediaRecorder.isTypeSupported(t));state.recorder=new MediaRecorder(state.stream,mime?{mimeType:mime}:undefined);state.chunks=[];discardVoiceOnStop=false;voiceDraftBlob=null;showVoiceComposer();$("voiceDraftPreview").classList.add("hidden");$("stopVoiceRecording").classList.remove("hidden");ui.send.disabled=true;voiceStartedAt=Date.now();$("voiceRecordTimer").textContent="0:00";state.recorder.ondataavailable=e=>{if(e.data.size)state.chunks.push(e.data);};state.recorder.onstop=()=>{const blob=new Blob(state.chunks,{type:state.recorder.mimeType||"audio/webm"});state.stream?.getTracks().forEach(t=>t.stop());state.stream=null;ui.voice.classList.remove("recording");if(voiceTimerInterval){clearInterval(voiceTimerInterval);voiceTimerInterval=null;}if(discardVoiceOnStop){resetVoiceComposer();return;}voiceDraftBlob=blob;voiceDraftUrl=URL.createObjectURL(blob);$("voiceDraftPreview").src=voiceDraftUrl;$("voiceDraftPreview").classList.remove("hidden");$("stopVoiceRecording").classList.add("hidden");ui.send.disabled=!blob.size;};state.recorder.start(250);ui.voice.classList.add("recording");voiceTimerInterval=setInterval(()=>$("voiceRecordTimer").textContent=formatVoiceTime(Date.now()-voiceStartedAt),250);}catch(e){state.stream?.getTracks().forEach(t=>t.stop());state.stream=null;resetVoiceComposer();toast("Microphone unavailable: "+errorText(e));}}
  function stopVoiceRecording(){if(state.recorder?.state==="recording")state.recorder.stop();}
  function cancelVoiceRecording(){if(state.recorder?.state==="recording"){discardVoiceOnStop=true;state.recorder.stop();}else resetVoiceComposer();}
  async function sendVoice(blob){if(blob.size>15*1024*1024)throw new Error("Voice message is too large.");const ext=blob.type.includes("mp4")?"m4a":blob.type.includes("ogg")?"ogg":"webm";const path=`${state.conversation}/${state.user.id}/${crypto.randomUUID()}.${ext}`;const {error:uploadError}=await db.storage.from("unic-chat-media").upload(path,blob,{contentType:blob.type,upsert:false});if(uploadError)throw uploadError;const {data,error}=await db.from("unic_messages").insert({conversation_id:state.conversation,sender_id:state.user.id,message_type:"voice",body:null,attachment_path:path}).select().single();if(error){await db.storage.from("unic-chat-media").remove([path]);throw error;}renderMessage(data);notifySend(data.id);}
  function urlBase64ToUint8Array(value){const padding="=".repeat((4-value.length%4)%4);const base64=(value+padding).replace(/-/g,"+").replace(/_/g,"/");return Uint8Array.from(atob(base64),c=>c.charCodeAt(0));}
  async function enableNotifications(){if(!state.user){toast("Sign in before enabling notifications.");return;}if(!("Notification"in window)||!("serviceWorker"in navigator)||!("PushManager"in window)){toast("Push notifications are not supported in this browser.");return;}const buttons=[$("enableNotificationsBtn"),$("openNotificationSettings")].filter(Boolean);buttons.forEach(b=>b.disabled=true);try{const permission=await Notification.requestPermission();if(permission!=="granted")throw new Error("Notification permission was not granted.");const registration=await navigator.serviceWorker.ready;let subscription=await registration.pushManager.getSubscription();if(!subscription){subscription=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:urlBase64ToUint8Array(VAPID_PUBLIC_KEY)});}const json=subscription.toJSON();if(!subscription.endpoint||!json.keys?.p256dh||!json.keys?.auth)throw new Error("The browser returned an incomplete push subscription.");const {data,error}=await db.from("unic_push_subscriptions").upsert({user_id:state.user.id,endpoint:subscription.endpoint,p256dh:json.keys.p256dh,auth:json.keys.auth},{onConflict:"endpoint"});if(error)throw error;toast("Device subscription saved. Push delivery still needs its server function and VAPID secrets.");}catch(e){toast("Could not enable notifications: "+errorText(e));}finally{buttons.forEach(b=>b.disabled=false);}}
  function switchSection(section){document.querySelectorAll("[data-section]").forEach(b=>b.classList.toggle("active",b.dataset.section===section));$("sectionHeading").textContent=({chats:"Chats",updates:"Updates",calls:"Calls",settings:"Settings"})[section];$("sectionCaption").textContent=({chats:"Your conversations, all in one place",updates:"Moments from your people",calls:"Your recent calls",settings:"Your account and preferences"})[section];["peoplePanel","updatesPanel","callsPanel","settingsPanel"].forEach(id=>$(id).classList.add("hidden"));({chats:"peoplePanel",updates:"updatesPanel",calls:"callsPanel",settings:"settingsPanel"})[section]&&$(({chats:"peoplePanel",updates:"updatesPanel",calls:"callsPanel",settings:"settingsPanel"})[section]).classList.remove("hidden");if(section==="updates")loadStatuses().catch(e=>console.warn(e));if(section==="calls")loadCallHistory().catch(e=>console.warn(e));if(section==="chats")renderPeople();}
  function subscribeInbox(){if(state.inboxChannel)db.removeChannel(state.inboxChannel);state.inboxChannel=db.channel("inbox-"+state.user.id).on("postgres_changes",{event:"INSERT",schema:"public",table:"unic_messages"},payload=>{const m=payload.new;if(m.sender_id!==state.user.id&&m.conversation_id!==state.conversation){toast("New message received.");}loadConversations().catch(()=>{});}).subscribe();}
   async function updateLastSeen(){
  if(!state.user)return;
  const {error}=await db.from("unic_profiles")
    .update({last_seen_at:new Date().toISOString()})
    .eq("id",state.user.id);
  if(error)console.warn("Last seen update failed:",error);
}

async function startPresence(){
  if(!state.user)return;

  await updateLastSeen();

  state.presenceChannel=db.channel("uni-presence",{
    config:{presence:{key:state.user.id}}
  });

  state.presenceChannel
    .on("presence",{event:"sync"},()=>{
      const presence=state.presenceChannel.presenceState();
      state.onlineUsers=new Set(Object.keys(presence));
      renderPeople();
    })
    .subscribe(async status=>{
      if(status==="SUBSCRIBED"){
        await state.presenceChannel.track({
          user_id:state.user.id,
          online_at:new Date().toISOString()
        });
      }
    });

  state.presenceTimer=setInterval(updateLastSeen,30000);
}
  async function initialize(user){
    if(!user||!db)return;if(state.initializedUserId===user.id)return;state.initializedUserId=user.id;state.user=user;try{localStorage.setItem(OFFLINE_USER_KEY,user.id);}catch(e){}
    ui.auth.classList.add("hidden");ui.app.classList.remove("hidden");$("mobileNav").classList.remove("hidden");switchSection("chats");
    try{await loadMyProfile();await loadPeople();await loadConversations();
      if(navigator.onLine){startPresence().catch(e=>console.warn("Presence unavailable:",e));await loadStatuses().catch(e=>console.warn("Statuses unavailable:",e));subscribeInbox();subscribeToIncomingCalls().catch(e=>console.warn("Incoming call setup:",e));loadCallHistory().catch(e=>console.warn("Call history:",e));flushOfflineOutbox().catch(e=>console.warn("Offline sync:",e));}
      else toast("Offline mode · saved conversations are ready. Pending messages will send when connected.");
      setComposerEnabled(false);
    }catch(error){console.warn("Restoring cached u n i chat data:",error);const [profile,people,conversations]=await Promise.all([loadOfflineProfile().catch(()=>null),loadOfflinePeople().catch(()=>[]),loadOfflineConversations().catch(()=>[])]);if(!profile&&!conversations.length){state.initializedUserId=null;toast("No saved chats on this device yet. Connect once to load your conversations.");return;}state.profile=profile||{id:user.id};state.people=people;state.conversations=conversations;setAvatar(state.profile.avatar_path);$("profileNameInput").value=state.profile.display_name||"";$("profileUsernameInput").value=state.profile.username||"";renderPeople();setComposerEnabled(false);toast("Offline mode · restored saved conversations and messages.");}
  }
function openForwardModal(message){
    messageToForward=message;
    const list=$("forwardConversationList");
    list.replaceChildren();
    if(!state.conversations.length){const empty=document.createElement("p");empty.className="muted small";empty.textContent="Start a conversation before forwarding.";list.append(empty);}
    for(const conversation of state.conversations){
      const button=document.createElement("button");
      button.type="button";
      button.className="forward-target";
      const avatar=document.createElement("span");
      avatar.className="forward-target-avatar";
      avatar.textContent=(conversation.profile.display_name||"U").slice(0,1).toUpperCase();
      const name=document.createElement("strong");
      name.textContent=conversation.profile.display_name||"Conversation";
      const kind=document.createElement("small");
      kind.textContent=conversation.conversationType==="group"?"Group chat":"Private chat";
      button.append(avatar,name,kind);
      button.addEventListener("click",()=>forwardMessageToConversation(conversation));
      list.append(button);
    }
    $("forwardModal").classList.remove("hidden");
  }
  async function forwardMessageToConversation(target){
    if(!messageToForward||!target)return;
    const original=messageToForward;
    const list=$("forwardConversationList");
    list.querySelectorAll("button").forEach(b=>b.disabled=true);
    let copiedPath=null;
    try{
      let attachmentPath=null;
      if(original.attachment_path){
        const sourceUrl=await mediaSignedUrl(original.attachment_path);
        const response=await fetch(sourceUrl);
        if(!response.ok)throw new Error("Could not download the original attachment.");
        const blob=await response.blob();
        const extension=(original.attachment_path.split(".").pop()||"bin").toLowerCase();
        copiedPath=target.conversationId+"/"+state.user.id+"/"+crypto.randomUUID()+"."+extension;
        const {error:uploadError}=await db.storage.from("unic-chat-media").upload(copiedPath,blob,{contentType:blob.type||attachmentMimeType({name:original.body||original.attachment_path,type:""}),upsert:false});
        if(uploadError)throw uploadError;
        attachmentPath=copiedPath;
      }
      const {data,error}=await db.from("unic_messages").insert({
        conversation_id:target.conversationId,
        sender_id:state.user.id,
        body:original.body,
        message_type:original.message_type,
        attachment_path:attachmentPath,
        forwarded_from_id:original.id
      }).select().single();
      if(error)throw error;
      $("forwardModal").classList.add("hidden");
      messageToForward=null;
      await loadConversations();
      if(state.conversation===target.conversationId)await renderMessage(data);
      toast("Message forwarded.");
    }catch(error){
      if(copiedPath)await db.storage.from("unic-chat-media").remove([copiedPath]);
      toast("Could not forward message: "+errorText(error));
      list.querySelectorAll("button").forEach(b=>b.disabled=false);
    }
  }
  function openGroupModal(){
    selectedGroupMembers.clear();
    $("groupNameInput").value="";
    $("groupMemberSearch").value="";
    $("groupMemberList").replaceChildren();
    renderGroupMemberChoices();
    $("groupModal").classList.remove("hidden");
  }
  function renderGroupMemberChoices(){
    const query=$("groupMemberSearch").value.trim().toLowerCase();
    const list=$("groupMemberList");
    list.replaceChildren();
    const people=state.people.filter(p=>`${p.display_name||""} ${p.username||""}`.toLowerCase().includes(query));
    for(const person of people){
      const label=document.createElement("label");
      label.className="group-member-option";
      const checkbox=document.createElement("input");
      checkbox.type="checkbox";
      checkbox.value=person.id;
      checkbox.checked=selectedGroupMembers.has(person.id);
      checkbox.addEventListener("change",()=>{
        if(checkbox.checked)selectedGroupMembers.add(person.id);
        else selectedGroupMembers.delete(person.id);
        $("groupSelectedCount").textContent=selectedGroupMembers.size+" selected";
      });
      const name=document.createElement("strong");
      name.textContent=person.display_name||person.username||"Member";
      const handle=document.createElement("small");
      handle.textContent=person.username?"@"+person.username:"";
      label.append(checkbox,name,handle);
      list.append(label);
    }
    if(!people.length){const empty=document.createElement("p");empty.className="muted small";empty.textContent="No matching people.";list.append(empty);}
    $("groupSelectedCount").textContent=selectedGroupMembers.size+" selected";
  }
  const selectedGroupMembers=new Set();
  let messageToForward=null;
  async function createGroup(){
    const title=$("groupNameInput").value.trim();
    if(!title||title.length>60){toast("Enter a group name (up to 60 characters).");return;}
    if(!selectedGroupMembers.size){toast("Select at least one person.");return;}
    const button=$("createGroupSubmit");
    button.disabled=true;button.textContent="Creating…";
    try{
      const {data,error}=await db.rpc("create_unic_group",{p_title:title,p_member_ids:[...selectedGroupMembers]});
      if(error)throw error;
      if(!data)throw new Error("The group was not created.");
      $("groupModal").classList.add("hidden");
      selectedGroupMembers.clear();
      await loadConversations();
      const group=state.conversations.find(c=>c.conversationId===data);
      if(group)await openConversation(data,group.profile);
      toast("Group created.");
    }catch(error){toast("Could not create group: "+errorText(error));}
    finally{button.disabled=false;button.textContent="Create group";}
  }

  const groupAddSelection=new Set();let activeGroupSettings=null;
  async function openGroupSettings(){
    if(!state.conversation||state.conversationType!=="group")return;const cid=state.conversation;
    try{
      const [{data:group,error:ge},{data:members,error:me}]=await Promise.all([db.from("unic_conversations").select("id,title,group_description,group_avatar_path,created_by").eq("id",cid).single(),db.from("unic_conversation_members").select("user_id,member_role,joined_at").eq("conversation_id",cid).order("joined_at",{ascending:true})]);
      if(ge)throw ge;if(me)throw me;if(state.conversation!==cid)return;const mine=members.find(m=>m.user_id===state.user.id);if(!mine)throw new Error("You are no longer a member of this group.");
      activeGroupSettings={id:cid,group,members,role:mine.member_role};$("groupSettingsName").value=group.title||"";$("groupSettingsDescription").value=group.group_description||"";$("groupSettingsCount").textContent=members.length+" members";renderGroupAvatarPreview(group.group_avatar_path);
      const admin=["owner","admin"].includes(mine.member_role),owner=mine.member_role==="owner";$("groupSettingsName").disabled=!admin;$("groupSettingsDescription").disabled=!admin;$("groupPhotoUploadBtn").classList.toggle("hidden",!admin);$("groupPhotoRemoveBtn").classList.toggle("hidden",!admin||!group.group_avatar_path);$("saveGroupInfoBtn").classList.toggle("hidden",!admin);$("groupAddMembersPanel").classList.toggle("hidden",!admin);
      $("groupSettingsHint").textContent=owner?"You are the group owner. Only you can appoint or remove admins.":mine.member_role==="admin"?"You are an admin. You can manage group information and members.":"Only admins can edit group information or add members.";
      $("groupSettingsMembers").replaceChildren();
      for(const m of members){const p=m.user_id===state.user.id?state.profile:await fetchProfile(m.user_id).catch(()=>null);const row=document.createElement("div");row.className="group-settings-member";const av=document.createElement("span");av.className="group-settings-avatar";av.textContent=(p?.display_name||p?.username||"U").slice(0,1).toUpperCase();const copy=document.createElement("span");copy.className="group-settings-member-copy";const name=document.createElement("strong");name.textContent=(p?.display_name||p?.username||"Member")+(m.user_id===state.user.id?" (You)":"");const role=document.createElement("small");role.textContent=m.member_role==="owner"?"Group owner":m.member_role==="admin"?"Admin":"Member";copy.append(name,role);row.append(av,copy);
        if(m.member_role!=="owner"&&m.user_id!==state.user.id&&(owner||admin&&m.member_role==="member")){const actions=document.createElement("div");actions.className="group-member-actions";if(owner){const rb=document.createElement("button");rb.type="button";rb.textContent=m.member_role==="admin"?"Remove admin":"Make admin";rb.addEventListener("click",()=>changeGroupRole(m.user_id,m.member_role==="admin"?"member":"admin"));actions.append(rb);}const rm=document.createElement("button");rm.type="button";rm.className="danger-text-btn";rm.textContent="Remove";rm.addEventListener("click",()=>removeGroupMember(m.user_id));actions.append(rm);row.append(actions);}
        $("groupSettingsMembers").append(row);}
      groupAddSelection.clear();renderGroupAddChoices();$("groupSettingsModal").classList.remove("hidden");
    }catch(e){toast("Could not open group settings: "+errorText(e));}
  }
  function renderGroupAvatarPreview(path){const img=$("groupSettingsPhoto");const fallback=$("groupSettingsPhotoFallback");const url=avatarUrl(path);if(url){img.src=url;img.classList.remove("hidden");fallback.classList.add("hidden");}else{img.removeAttribute("src");img.classList.add("hidden");fallback.classList.remove("hidden");}}
  async function uploadGroupAvatar(file){if(!activeGroupSettings||!file)return;if(!["owner","admin"].includes(activeGroupSettings.role))throw new Error("Only group admins can change this photo.");if(!file.type.startsWith("image/"))throw new Error("Choose an image file.");if(file.size>5*1024*1024)throw new Error("Choose an image smaller than 5 MB.");const ext=({"image/jpeg":"jpg","image/png":"png","image/webp":"webp","image/gif":"gif"})[file.type];if(!ext)throw new Error("Use JPG, PNG, WEBP or GIF.");const cid=activeGroupSettings.id;const path="groups/"+cid+"/"+Date.now()+"-"+Math.random().toString(36).slice(2)+"."+ext;const oldPath=activeGroupSettings.group.group_avatar_path;const {error:uploadError}=await db.storage.from("unic-profile-pictures").upload(path,file,{contentType:file.type,cacheControl:"3600"});if(uploadError)throw uploadError;const {error}=await db.rpc("unic_group_set_avatar",{p_conversation_id:cid,p_avatar_path:path});if(error){await db.storage.from("unic-profile-pictures").remove([path]);throw error;}activeGroupSettings.group.group_avatar_path=path;renderGroupAvatarPreview(path);if(oldPath)await db.storage.from("unic-profile-pictures").remove([oldPath]);await loadConversations();const current=state.conversations.find(c=>c.conversationId===cid);if(current){state.partner=current.profile;setPartnerAvatar(path);}$("groupPhotoRemoveBtn").classList.remove("hidden");toast("Group photo updated.");}
  async function removeGroupAvatar(){if(!activeGroupSettings)return;const path=activeGroupSettings.group.group_avatar_path;if(!path)return;if(!confirm("Remove this group's profile picture?"))return;const cid=activeGroupSettings.id;const {error}=await db.rpc("unic_group_set_avatar",{p_conversation_id:cid,p_avatar_path:null});if(error)throw error;activeGroupSettings.group.group_avatar_path=null;renderGroupAvatarPreview(null);$("groupPhotoRemoveBtn").classList.add("hidden");await db.storage.from("unic-profile-pictures").remove([path]);await loadConversations();const current=state.conversations.find(c=>c.conversationId===cid);if(current){state.partner=current.profile;setPartnerAvatar(null);}toast("Group photo removed.");}
  function renderGroupAddChoices(){const list=$("groupAddChoices");if(!list||!activeGroupSettings)return;list.replaceChildren();const existing=new Set(activeGroupSettings.members.map(m=>m.user_id)),q=$("groupAddSearch").value.trim().toLowerCase();const people=state.people.filter(p=>!existing.has(p.id)&&`${p.display_name||""} ${p.username||""}`.toLowerCase().includes(q));for(const p of people){const label=document.createElement("label");label.className="group-member-option";const cb=document.createElement("input");cb.type="checkbox";cb.checked=groupAddSelection.has(p.id);cb.addEventListener("change",()=>cb.checked?groupAddSelection.add(p.id):groupAddSelection.delete(p.id));const n=document.createElement("strong");n.textContent=p.display_name||p.username||"Member";label.append(cb,n);list.append(label);}if(!people.length){const empty=document.createElement("p");empty.className="muted small";empty.textContent="No available people to add.";list.append(empty);}}
  async function saveGroupInfo(){if(!activeGroupSettings)return;try{const {error}=await db.rpc("unic_group_update",{p_conversation_id:activeGroupSettings.id,p_title:$("groupSettingsName").value.trim(),p_description:$("groupSettingsDescription").value.trim()});if(error)throw error;await loadConversations();const g=state.conversations.find(c=>c.conversationId===activeGroupSettings.id);if(g){state.partner=g.profile;$("partnerName").textContent=g.profile.display_name;}toast("Group information updated.");await openGroupSettings();}catch(e){toast("Could not save group information: "+errorText(e));}}
  async function addGroupMembers(){if(!activeGroupSettings||!groupAddSelection.size)return toast("Select at least one person.");try{const {error}=await db.rpc("unic_group_add_members",{p_conversation_id:activeGroupSettings.id,p_member_ids:[...groupAddSelection]});if(error)throw error;groupAddSelection.clear();await loadConversations();toast("Participants added.");await openGroupSettings();}catch(e){toast("Could not add participants: "+errorText(e));}}
  async function changeGroupRole(uid,role){if(!activeGroupSettings||!confirm(role==="admin"?"Make this member a group admin?":"Remove this member's admin role?"))return;try{const {error}=await db.rpc("unic_group_set_role",{p_conversation_id:activeGroupSettings.id,p_user_id:uid,p_role:role});if(error)throw error;toast("Member role updated.");await openGroupSettings();}catch(e){toast("Could not update member role: "+errorText(e));}}
  async function removeGroupMember(uid){if(!activeGroupSettings||!confirm("Remove this person from the group?"))return;try{const {error}=await db.rpc("unic_group_remove_member",{p_conversation_id:activeGroupSettings.id,p_user_id:uid});if(error)throw error;await loadConversations();toast("Member removed.");await openGroupSettings();}catch(e){toast("Could not remove member: "+errorText(e));}}
  async function leaveCurrentGroup(){if(!activeGroupSettings||!confirm("Exit this group? You will stop receiving its messages."))return;try{const cid=activeGroupSettings.id;const {error}=await db.rpc("unic_group_leave",{p_conversation_id:cid});if(error)throw error;$("groupSettingsModal").classList.add("hidden");activeGroupSettings=null;state.conversation=null;state.partner=null;state.conversationType="direct";$("groupSettingsBtn").classList.add("hidden");$("chatPanel").classList.remove("mobile-open");$("chatActive").classList.add("hidden");$("chatEmptyState").classList.remove("hidden");setComposerEnabled(false);if(state.messageChannel){await db.removeChannel(state.messageChannel);state.messageChannel=null;}await loadConversations();toast("You left the group.");}catch(e){toast("Could not exit group: "+errorText(e));}}

  let chatWallpaperObjectUrl=null;
  function openWallpaperDB(){
    return new Promise((resolve,reject)=>{
      const request=indexedDB.open("uni-chat-preferences",1);
      request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains("wallpapers"))request.result.createObjectStore("wallpapers");};
      request.onsuccess=()=>resolve(request.result);
      request.onerror=()=>reject(request.error);
    });
  }
  async function saveChatWallpaper(file){
    if(!file||!file.type.startsWith("image/"))throw new Error("Choose an image file.");
    if(file.size>12*1024*1024)throw new Error("Choose an image smaller than 12 MB.");
    const database=await openWallpaperDB();
    await new Promise((resolve,reject)=>{
      const tx=database.transaction("wallpapers","readwrite");
      tx.objectStore("wallpapers").put(file,state.conversation||"global");
      tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);
    });
    database.close();applyChatWallpaper(file);
  }
  function applyChatWallpaper(blob){
    if(chatWallpaperObjectUrl)URL.revokeObjectURL(chatWallpaperObjectUrl);
    chatWallpaperObjectUrl=URL.createObjectURL(blob);
    $("messages").style.setProperty("--chat-wallpaper-image",'url("'+chatWallpaperObjectUrl+'")');
    $("messages").classList.add("has-wallpaper");
  }
  async function loadChatWallpaper(){
    try{
      const database=await openWallpaperDB();
      const blob=await new Promise((resolve,reject)=>{
        const request=database.transaction("wallpapers","readonly").objectStore("wallpapers").get(state.conversation||"global");
        request.onsuccess=()=>resolve(request.result||null);request.onerror=()=>reject(request.error);
      });
      database.close();
      if(blob)applyChatWallpaper(blob);
      else $("messages").classList.remove("has-wallpaper");
    }catch(error){console.warn("Chat wallpaper could not be loaded:",error);}
  }
  async function clearChatWallpaper(){
    const database=await openWallpaperDB();
    await new Promise((resolve,reject)=>{
      const tx=database.transaction("wallpapers","readwrite");
      tx.objectStore("wallpapers").delete(state.conversation||"global");
      tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);
    });
    database.close();
    if(chatWallpaperObjectUrl)URL.revokeObjectURL(chatWallpaperObjectUrl);
    chatWallpaperObjectUrl=null;
    $("messages").style.removeProperty("--chat-wallpaper-image");
    $("messages").classList.remove("has-wallpaper");
  }
  function bindEvents(){
     window.addEventListener("online",updateNetworkStatus);window.addEventListener("offline",updateNetworkStatus);updateNetworkStatus();
     $("chatWallpaperBtn").addEventListener("click",()=>{$("chatWallpaperInput").click();});
     $("chatWallpaperBtn").addEventListener("dblclick",async()=>{try{await clearChatWallpaper();toast("This chat background was reset.");}catch(error){toast("Could not reset background: "+errorText(error));}});
     $("chatWallpaperInput").addEventListener("change",async e=>{
       const file=e.target.files?.[0];e.target.value="";
       if(!file)return;
       try{await saveChatWallpaper(file);toast("Chat background updated.");}
       catch(error){toast("Could not set chat background: "+errorText(error));}
     });
     $("chatWallpaperBtn").addEventListener("contextmenu",async e=>{
       e.preventDefault();
       try{await clearChatWallpaper();toast("Chat background reset.");}
       catch(error){toast("Could not reset background: "+errorText(error));}
     });
     $("cancelReplyBtn").addEventListener("click", cancelReply);
    $("createGroupBtn").addEventListener("click",openGroupModal);
     $("groupSettingsBtn").addEventListener("click",openGroupSettings);
     $("closeGroupSettings").addEventListener("click",()=>$("groupSettingsModal").classList.add("hidden"));
     $("groupSettingsModal").addEventListener("click",e=>{if(e.target===$("groupSettingsModal"))$("groupSettingsModal").classList.add("hidden");});
     $("saveGroupInfoBtn").addEventListener("click",saveGroupInfo);
     $("groupPhotoUploadBtn").addEventListener("click",()=>$("groupPhotoInput").click());
     $("groupPhotoInput").addEventListener("change",async e=>{const file=e.target.files?.[0];e.target.value="";try{await uploadGroupAvatar(file);}catch(error){toast("Could not update group photo: "+errorText(error));}});
     $("groupPhotoRemoveBtn").addEventListener("click",async()=>{try{await removeGroupAvatar();}catch(error){toast("Could not remove group photo: "+errorText(error));}});
     $("groupAddSearch").addEventListener("input",renderGroupAddChoices);
     $("groupAddMembersBtn").addEventListener("click",addGroupMembers);
     $("leaveGroupBtn").addEventListener("click",leaveCurrentGroup);
    $("closeForwardModal").addEventListener("click",()=>$("forwardModal").classList.add("hidden"));
    $("forwardModal").addEventListener("click",e=>{if(e.target===$("forwardModal"))$("forwardModal").classList.add("hidden");});
    $("closeGroupModal").addEventListener("click",()=>$("groupModal").classList.add("hidden"));
    $("groupModal").addEventListener("click",e=>{if(e.target===$("groupModal"))$("groupModal").classList.add("hidden");});
    $("groupMemberSearch").addEventListener("input",renderGroupMemberChoices);
    $("createGroupSubmit").addEventListener("click",createGroup);
    $("showLoginBtn").addEventListener("click",showLoginMode);$("showSignupBtn").addEventListener("click",showSignupMode);
    document.querySelectorAll(".password-toggle").forEach(btn=>btn.addEventListener("click",()=>{const input=$(btn.dataset.target);input.type=input.type==="password"?"text":"password";btn.textContent=input.type==="password"?"Show":"Hide";}));
    ui.signup.addEventListener("submit",async e=>{e.preventDefault();const displayName=$("displayName").value.trim(),username=$("username").value.trim().toLowerCase(),email=$("signupEmail").value.trim(),password=$("signupPassword").value;if(!displayName||displayName.length>40||! /^[a-zA-Z0-9_]{3,20}$/.test(username)){showAuthError("Check your name and username (3–20 letters/numbers/underscores).");return;}const passwordError=passwordPolicyError(password,email,username);if(passwordError){showAuthError(passwordError);return;}const btn=$("signupBtn");btn.disabled=true;btn.textContent="Creating account…";try{const {data,error}=await db.auth.signUp({email,password,options:{emailRedirectTo:location.href.split("#")[0],data:{display_name:displayName,username}}});if(error)throw error;if(data.session)await initialize(data.user);else showAuthMessage("Account created. Check your email to confirm, then sign in.");}catch(err){showAuthError("Registration failed: "+errorText(err));}finally{btn.disabled=false;btn.textContent="Create account";}});
    ui.login.addEventListener("submit",async e=>{e.preventDefault();const btn=$("loginBtn");btn.disabled=true;btn.textContent="Signing in…";try{const {data,error}=await db.auth.signInWithPassword({email:$("email").value.trim(),password:$("password").value});if(error)throw error;await initialize(data.user);}catch(err){showAuthError("Login failed: "+errorText(err));}finally{btn.disabled=false;btn.textContent="Sign in";}});
    $("recoverBtn").addEventListener("click",async()=>{const email=$("email").value.trim();if(!email){showAuthError("Enter your email address first.");return;}const btn=$("recoverBtn");btn.disabled=true;try{const {error}=await db.auth.resetPasswordForEmail(email,{redirectTo:location.href.split("#")[0]});if(error)throw error;showAuthMessage("If an account exists for that email, password reset instructions have been sent.");}catch(e){showAuthError(errorText(e));}finally{btn.disabled=false;}});
    $("resetPasswordForm").addEventListener("submit",async e=>{e.preventDefault();const password=$("newPassword").value,confirm=$("confirmNewPassword").value;const passwordError=passwordPolicyError(password);if(passwordError){showAuthError(passwordError);return;}if(password!==confirm){showAuthError("The passwords do not match.");return;}const btn=$("saveNewPasswordBtn");btn.disabled=true;btn.textContent="Updating…";try{const {error}=await db.auth.updateUser({password});if(error)throw error;passwordRecoveryPending=false;await db.auth.signOut();window.history.replaceState(null,"",window.location.pathname);$("newPassword").value="";$("confirmNewPassword").value="";showLoginMode();showAuthMessage("Your password has been changed. Sign in with your new password.");}catch(err){showAuthError("Could not update password: "+errorText(err));}finally{btn.disabled=false;btn.textContent="Update password";}});
    $("backToLoginBtn").addEventListener("click",showLoginMode);
    ui.composer.addEventListener("submit",async e=>{e.preventDefault();if(!state.conversation)return;if(voiceDraftBlob){const blob=voiceDraftBlob;ui.send.disabled=true;try{await sendVoice(blob);resetVoiceComposer();}catch(err){toast("Voice message could not be sent: "+errorText(err));ui.send.disabled=false;}return;}const body=ui.message.value.trim();if(!body)return;ui.send.disabled=true;try{await sendTextMessage(body);ui.message.value="";}catch(err){toast("Message could not be sent: "+errorText(err));}finally{ui.send.disabled=false;ui.message.focus();}});
    $("peopleSearch").addEventListener("input",renderPeople);$("newChatBtn").addEventListener("click",()=>{$("peopleSearch").focus();$("peopleSearch").scrollIntoView({behavior:"smooth",block:"center"});});$("emptyFindPeopleBtn").addEventListener("click",()=>{$("peopleSearch").focus();});
    $("backToPeopleBtn").addEventListener("click",()=>{$("chatPanel").classList.remove("mobile-open");$("chatActive").classList.add("hidden");$("chatEmptyState").classList.remove("hidden");state.conversation=null;setComposerEnabled(false);if(state.messageChannel){db.removeChannel(state.messageChannel);state.messageChannel=null;}});                                                                                                                                                          
       document.querySelectorAll("[data-section]").forEach(btn=>btn.addEventListener("click",()=>{switchSection(btn.dataset.section);if(window.innerWidth<=650){$("chatPanel").classList.remove("mobile-open");}}));
    $("mainMenuBtn").addEventListener("click",e=>{e.stopPropagation();$("mainMenu").classList.toggle("hidden");$("mainMenuBtn").setAttribute("aria-expanded",String(!$("mainMenu").classList.contains("hidden")));});document.addEventListener("click",e=>{if(!$("mainMenu").contains(e.target)&&!$("mainMenuBtn").contains(e.target))$("mainMenu").classList.add("hidden");});
    $("menuProfileBtn").addEventListener("click",()=>{$("profileModal").classList.remove("hidden");$("mainMenu").classList.add("hidden");});$("menuSettingsBtn").addEventListener("click",()=>switchSection("settings"));$("menuPrivacyBtn").addEventListener("click",()=>{switchSection("settings");toast("Privacy controls are not exposed by the inspected backend.");});$("menuNotificationsBtn").addEventListener("click",enableNotifications);$("menuHelpBtn").addEventListener("click",()=>toast("For help, review the README included with this project."));$("menuLogoutBtn").addEventListener("click",signOut);
    $("logoutBtn").addEventListener("click",signOut);$("openProfileSettings").addEventListener("click",()=>$("profileModal").classList.remove("hidden"));$("openNotificationSettings").addEventListener("click",enableNotifications);$("openPrivacySettings").addEventListener("click",()=>toast("No privacy preference table or API was found; no inactive toggles are shown."));
    $("myStatusAction").addEventListener("click",openActionSheet);$("myStatusViewBtn").addEventListener("click",async()=>{const button=$("myStatusViewBtn");button.disabled=true;try{await loadStatuses();const mine=state.statusGroups.get(state.user.id)||[];if(mine.length)await openStatusViewer(mine,"Your status");else openActionSheet();}catch(error){toast("Could not load your status: "+errorText(error));}finally{button.disabled=false;}});$("cancelActionSheet").addEventListener("click",closeActionSheet);$("actionSheet").addEventListener("click",e=>{if(e.target===$("actionSheet"))closeActionSheet();});$("addStatusAction").addEventListener("click",()=>{closeActionSheet();openStatusComposer();});$("changeProfilePhotoBtn").addEventListener("click",()=>{closeActionSheet();$("profilePhotoInput").click();});
    $("profilePhotoInput").addEventListener("change",e=>{uploadProfilePhoto(e.target.files?.[0]);e.target.value="";});$("closeStatusComposer").addEventListener("click",closeStatusComposer);$("createTextStatusBtn").addEventListener("click",()=>{$("statusChoiceView").classList.add("hidden");$("textStatusEditor").classList.remove("hidden");});$("mediaStatusOption").addEventListener("click",()=>$("statusMediaInput").click());
    let voiceRecorder=null,voiceChunks=[],voiceStream=null,voiceStartedAt=0;
    $("voiceStatusOption").addEventListener("click",()=>{$("statusChoiceView").classList.add("hidden");$("voiceStatusEditor").classList.remove("hidden");});
    $("startVoiceStatus").addEventListener("click",async()=>{
      if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){toast("Voice recording is not supported in this browser.");return;}
      try{
        voiceStream=await navigator.mediaDevices.getUserMedia({audio:true});
        const types=["audio/mp4","audio/webm;codecs=opus","audio/webm","audio/ogg;codecs=opus"];
        const mime=types.find(t=>MediaRecorder.isTypeSupported(t))||"";
        voiceRecorder=new MediaRecorder(voiceStream,mime?{mimeType:mime}:{});
        voiceChunks=[];voiceStartedAt=Date.now();
        voiceRecorder.ondataavailable=e=>{if(e.data.size)voiceChunks.push(e.data);};
        voiceRecorder.onstop=()=>{
          voiceStream?.getTracks().forEach(t=>t.stop());voiceStream=null;
          const blob=new Blob(voiceChunks,{type:voiceRecorder.mimeType||"audio/webm"});
          const ext=blob.type.includes("mp4")?"m4a":blob.type.includes("ogg")?"ogg":"webm";
          state.selectedFile=new File([blob],"voice-status."+ext,{type:blob.type});
          if(state.previewUrl)URL.revokeObjectURL(state.previewUrl);
          state.previewUrl=URL.createObjectURL(blob);
          $("voiceStatusPreview").src=state.previewUrl;$("voiceStatusPreview").classList.remove("hidden");
          $("startVoiceStatus").classList.add("hidden");$("stopVoiceStatus").classList.add("hidden");
          $("recordVoiceAgain").classList.remove("hidden");$("postVoiceStatus").classList.remove("hidden");
          $("voiceStatusDuration").textContent=formatAudioTime((Date.now()-voiceStartedAt)/1000);
        };
        voiceRecorder.start();$("startVoiceStatus").classList.add("hidden");$("stopVoiceStatus").classList.remove("hidden");$("voiceStatusDuration").textContent="Recording…";setTimeout(()=>{if(voiceRecorder?.state==="recording")voiceRecorder.stop();},60000);
      }catch(e){toast("Microphone access is required to record a voice status.");}
    });
    $("stopVoiceStatus").addEventListener("click",()=>{if(voiceRecorder?.state==="recording")voiceRecorder.stop();});
    $("recordVoiceAgain").addEventListener("click",()=>{state.selectedFile=null;$("voiceStatusPreview").pause();$("voiceStatusPreview").classList.add("hidden");$("recordVoiceAgain").classList.add("hidden");$("postVoiceStatus").classList.add("hidden");$("startVoiceStatus").classList.remove("hidden");});
    $("postVoiceStatus").addEventListener("click",postMediaStatus);
    $("statusViewCountBtn").addEventListener("click",()=>{$("statusViewerViews").classList.toggle("expanded");});
    $("statusShareBtn").addEventListener("click",shareCurrentStatus);

        $("statusMediaInput").addEventListener("change",e=>{const file=e.target.files?.[0];if(!file)return;if(!file.type.startsWith("image/")&&!file.type.startsWith("video/")){toast("Choose a photo or video.");return;}if(file.size>50*1024*1024){toast("Media must be smaller than 50 MB.");return;}state.selectedFile=file;if(state.previewUrl)URL.revokeObjectURL(state.previewUrl);state.previewUrl=URL.createObjectURL(file);const box=$("statusMediaPreview");box.replaceChildren();const el=document.createElement(file.type.startsWith("video/")?"video":"img");el.src=state.previewUrl;if(el.tagName==="VIDEO"){el.controls=true;el.playsInline=true;}else el.alt="Status preview";box.append(el);$("statusChoiceView").classList.add("hidden");$("mediaStatusEditor").classList.remove("hidden");});$("postTextStatus").addEventListener("click",postTextStatus);$("postMediaStatus").addEventListener("click",postMediaStatus);document.querySelectorAll("[data-color]").forEach(btn=>btn.addEventListener("click",()=>{state.statusColor=btn.dataset.color;$("textStatusEditor").style.background=state.statusColor;$("textStatusEditor").style.color="#fff";}));
    document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!$("statusViewer").classList.contains("hidden"))closeStatusViewer();});$("statusLikeBtn").addEventListener("click",toggleStatusLike);$("statusViewerBack").addEventListener("click",closeStatusViewer);$("statusViewerMore").addEventListener("click",e=>{e.stopPropagation();openStatusOptionsMenu();});$("statusViewerContent").addEventListener("pointerdown",e=>{
      if(e.target.closest("button")||e.target.closest("video,audio"))return;
      statusHoldTimer=setTimeout(()=>{pauseStatusPlayback();},220);
    });
    const releaseStatusHold=()=>{clearTimeout(statusHoldTimer);statusHoldTimer=null;if(statusHoldActive){resumeStatusPlayback();statusSwipeAt=Date.now();}};
    $("statusViewerContent").addEventListener("pointerup",releaseStatusHold);
    $("statusViewerContent").addEventListener("pointercancel",releaseStatusHold);
    $("statusViewerContent").addEventListener("pointerleave",releaseStatusHold);
    $("statusViewerContent").addEventListener("click",e=>{if(e.target.closest("video,button,audio,.status-audio-card"))return;if(Date.now()-statusSwipeAt<500)return;const rect=$("statusViewerContent").getBoundingClientRect();advanceStatus(e.clientX>rect.left+rect.width/2?1:-1);});
    let statusTouchX=0,statusTouchY=0,statusSwipeAt=0;$("statusViewerContent").addEventListener("touchstart",e=>{statusTouchX=e.touches[0].clientX;statusTouchY=e.touches[0].clientY;},{passive:true});$("statusViewerContent").addEventListener("touchend",e=>{const dx=e.changedTouches[0].clientX-statusTouchX,dy=e.changedTouches[0].clientY-statusTouchY;if(Math.abs(dx)>65&&Math.abs(dx)>Math.abs(dy)){statusSwipeAt=Date.now();advanceStatus(dx<0?1:-1);}},{passive:true});
    $("saveProfileBtn").addEventListener("click",saveProfile);document.querySelectorAll(".close-modal").forEach(b=>b.addEventListener("click",()=>b.closest(".modal-backdrop").classList.add("hidden")));$("profileModal").addEventListener("click",e=>{if(e.target===$("profileModal"))$("profileModal").classList.add("hidden");});
     $("statusHideBtn").addEventListener("click",hideCurrentStatusUser);
     ui.voice.addEventListener("click", startVoiceRecording);$("stopVoiceRecording").addEventListener("click",stopVoiceRecording);$("cancelVoiceRecording").addEventListener("click",cancelVoiceRecording);
    ui.attach.addEventListener("click",()=>ui.media.click());ui.media.addEventListener("change",async e=>{const file=e.target.files?.[0];if(!file)return;try{const type=file.type.startsWith("video/")?"video":file.type.startsWith("image/")?"image":"file";await sendAttachment(file,type);}catch(err){toast(errorText(err));}finally{ui.media.value="";}});
  }
 // WebRTC voice/video calling uses the repository's call_sessions and call_signals tables.
const callEl=id=>$(id);
 let callAudioContext=null;
 let callToneTimer=null;

 function unlockCallAudio(){
   const AudioContextClass=window.AudioContext||window.webkitAudioContext;
   if(!AudioContextClass)return;
   try{
     if(!callAudioContext)callAudioContext=new AudioContextClass();
     if(callAudioContext.state==="suspended")callAudioContext.resume().catch(()=>{});
   }catch(error){console.warn("Call audio unavailable:",error);}
 }
 document.addEventListener("pointerdown",unlockCallAudio,{once:true});

 function stopCallTone(){
   if(callToneTimer){clearInterval(callToneTimer);callToneTimer=null;}
 }

 function playCallTone(kind){
   stopCallTone();
   unlockCallAudio();
   if(!callAudioContext)return;

   const incoming=kind==="incoming";
   const tones=incoming
     ?[{frequency:880,duration:300},{frequency:660,duration:300}]
     :[{frequency:440,duration:450},{frequency:480,duration:450}];

   function playSequence(){
     if(!callAudioContext||callAudioContext.state!=="running")return;
     let offset=0;
     for(const tone of tones){
       const start=callAudioContext.currentTime+offset;
       const oscillator=callAudioContext.createOscillator();
       const gain=callAudioContext.createGain();
       oscillator.type="sine";
       oscillator.frequency.value=tone.frequency;
       gain.gain.setValueAtTime(0,start);
       gain.gain.linearRampToValueAtTime(0.14,start+0.025);
       gain.gain.setValueAtTime(0.14,start+tone.duration/1000-0.035);
       gain.gain.linearRampToValueAtTime(0,start+tone.duration/1000);
       oscillator.connect(gain);
       gain.connect(callAudioContext.destination);
       oscillator.start(start);
       oscillator.stop(start+tone.duration/1000);
       offset+=(tone.duration+130)/1000;
     }
   }

   playSequence();
   callToneTimer=setInterval(playSequence,incoming?1800:2400);
 }
function showCallUI(){callEl("callScreen").classList.remove("hidden");}
function setCallStatus(message){callEl("callStatus").textContent=message;}
function setCallTimer(){if(callState.timer)clearInterval(callState.timer);callState.startedAt=Date.now();callState.timer=setInterval(()=>{const sec=Math.floor((Date.now()-callState.startedAt)/1000);callEl("callTimer").textContent=String(Math.floor(sec/60)).padStart(2,"0")+":"+String(sec%60).padStart(2,"0");},1000);}
async function sendCallSignal(type,payload){if(!callState.id||!callState.partnerId||!state.user)throw new Error("Call session is not ready.");const {error}=await db.from("unic_call_signals").insert({call_id:callState.id,sender_id:state.user.id,recipient_id:callState.partnerId,signal_type:type,payload});if(error)throw error;}
function createCallPeer(){if(callState.peer)callState.peer.close();callState.peer=new RTCPeerConnection({iceServers:[{urls:"stun:stun.l.google.com:19302"},{urls:"stun:stun1.l.google.com:19302"}]});const pc=callState.peer;pc.onicecandidate=e=>{if(e.candidate)sendCallSignal("ice-candidate",e.candidate.toJSON()).catch(err=>{console.error(err);setCallStatus("Network signalling failed");});};pc.ontrack=e=>{const stream=e.streams[0];if(callState.type==="video"){callEl("remoteVideo").srcObject=stream;callEl("remoteVideo").classList.remove("hidden");callEl("remoteAudio").srcObject=null;}else{callEl("remoteAudio").srcObject=stream;callEl("remoteAudio").play().catch(()=>{});}};pc.onconnectionstatechange=()=>{if(pc.connectionState==="connected"){setCallStatus("Connected");if(!callState.timer)setCallTimer();}else if(pc.connectionState==="failed"){setCallStatus("Connection failed — try ending and calling again.");}else if(pc.connectionState==="disconnected"){setCallStatus("Connection interrupted…");}};return pc;}
async function acquireCallMedia(){if(!navigator.mediaDevices?.getUserMedia)throw new Error("Camera and microphone access requires HTTPS or localhost.");callState.stream=await navigator.mediaDevices.getUserMedia({audio:true,video:callState.type==="video"?{facingMode:"user"}:false});if(callState.type==="video"){callEl("localVideo").srcObject=callState.stream;callEl("localVideo").classList.remove("hidden");callEl("callAvatar").classList.add("hidden");}else{callEl("localVideo").srcObject=null;callEl("localVideo").classList.add("hidden");callEl("remoteVideo").classList.add("hidden");callEl("callAvatar").classList.remove("hidden");}return callState.stream;}
async function subscribeCallSignals(){if(callState.signals)await db.removeChannel(callState.signals);return new Promise((resolve,reject)=>{callState.signals=db.channel("uni-call-signals-"+callState.id).on("postgres_changes",{event:"INSERT",schema:"public",table:"unic_call_signals",filter:"call_id=eq."+callState.id},async payload=>{const signal=payload.new;if(!signal||signal.recipient_id!==state.user.id)return;try{if(signal.signal_type==="offer"){callState.offer=signal.payload;setCallStatus("Incoming call — accept to connect");if(callState.accepted)await answerIncomingOffer();}else if(signal.signal_type==="answer"){if(!callState.peer)return;await callState.peer.setRemoteDescription(new RTCSessionDescription(signal.payload));for(const candidate of callState.ice)await callState.peer.addIceCandidate(new RTCIceCandidate(candidate));callState.ice=[];}else if(signal.signal_type==="ice-candidate"){if(callState.peer?.remoteDescription)await callState.peer.addIceCandidate(new RTCIceCandidate(signal.payload));else callState.ice.push(signal.payload);}else if(signal.signal_type==="hangup"){await cleanupCall();toast("The other person ended the call.");}}catch(err){console.error("Call signal processing failed",err);setCallStatus("Call connection error");}}).subscribe(status=>{if(status==="SUBSCRIBED")resolve();if(["CHANNEL_ERROR","TIMED_OUT","CLOSED"].includes(status))reject(new Error("Could not subscribe to call signalling: "+status));});});}
async function subscribeCallStatus(){if(callState.status)await db.removeChannel(callState.status);const id=callState.id;callState.status=db.channel("uni-call-status-"+id).on("postgres_changes",{event:"UPDATE",schema:"public",table:"unic_call_sessions",filter:"id=eq."+id},async payload=>{const call=payload.new;if(!call||callState.id!==id)return;if(call.status==="accepted"){stopCallTone();setCallStatus("Accepted — connecting…");callEl("incomingCallActions").classList.add("hidden");}else if(["declined","ended","missed"].includes(call.status)){const msg=call.status==="declined"?"Call declined":call.status==="missed"?"Missed call":"Call ended";await cleanupCall();setCallStatus(msg);}}).subscribe();}
async function answerIncomingOffer(){if(!callState.offer||!callState.id||!callState.accepted||callState.peer)return;const pc=createCallPeer();const stream=callState.stream||await acquireCallMedia();stream.getTracks().forEach(track=>pc.addTrack(track,stream));await pc.setRemoteDescription(new RTCSessionDescription(callState.offer));for(const candidate of callState.ice)await pc.addIceCandidate(new RTCIceCandidate(candidate));callState.ice=[];const answer=await pc.createAnswer();await pc.setLocalDescription(answer);await sendCallSignal("answer",answer);callState.offer=null;setCallStatus("Connecting…");}
async function handleIncomingCall(call){if(!call||call.status!=="ringing"||call.callee_id!==state.user?.id||callState.id)return;callState.id=call.id;callState.type=call.call_type;callState.partnerId=call.caller_id;callState.incoming=call;callState.accepted=false;callState.offer=null;callState.ice=[];const profile=await fetchProfile(call.caller_id).catch(()=>null);callEl("callPersonName").textContent=profile?.display_name||"Incoming call";callEl("callAvatar").textContent=(profile?.display_name||"U").slice(0,1).toUpperCase();callEl("callAvatar").classList.remove("hidden");callEl("incomingCallActions").classList.remove("hidden");callEl("localVideo").classList.add("hidden");callEl("remoteVideo").classList.add("hidden");setCallStatus(call.call_type==="video"?"Incoming video call…":"Incoming voice call…");showCallUI();playCallTone("incoming");await subscribeCallStatus();await subscribeCallSignals();const {data:offer,error}=await db.from("unic_call_signals").select("payload").eq("call_id",call.id).eq("recipient_id",state.user.id).eq("signal_type","offer").order("created_at",{ascending:true}).limit(1).maybeSingle();if(error)throw error;if(offer&&!callState.offer)callState.offer=offer.payload;}
async function subscribeToIncomingCalls(){if(!state.user)return;if(callState.incomingChannel)await db.removeChannel(callState.incomingChannel);callState.incomingChannel=db.channel("uni-incoming-calls-"+state.user.id).on("postgres_changes",{event:"INSERT",schema:"public",table:"unic_call_sessions",filter:"callee_id=eq."+state.user.id},payload=>handleIncomingCall(payload.new).catch(err=>{console.error(err);toast("Incoming call could not be opened: "+errorText(err));})).subscribe();const {data,error}=await db.from("unic_call_sessions").select("id,conversation_id,caller_id,callee_id,call_type,status,created_at").eq("callee_id",state.user.id).eq("status","ringing").order("created_at",{ascending:false}).limit(1);if(error)throw error;if(data?.[0])await handleIncomingCall(data[0]);}
async function startCall(type){if(state.conversationType==="group"){toast("Voice and video calls are currently available in one-to-one chats.");return;}if(!state.user||!state.conversation||!state.partner){toast("Open a conversation before starting a call.");return;}if(callState.id){toast("You already have an active call.");return;}if(!window.RTCPeerConnection){toast("This browser does not support WebRTC calls.");return;}try{callState.type=type;callEl("callPersonName").textContent=state.partner.display_name||"u n i chat member";callEl("callAvatar").textContent=(state.partner.display_name||"U").slice(0,1).toUpperCase();callEl("incomingCallActions").classList.add("hidden");setCallStatus("Requesting microphone and camera…");showCallUI();await acquireCallMedia();const {data:members,error:membersError}=await db.from("unic_conversation_members").select("user_id").eq("conversation_id",state.conversation);if(membersError)throw membersError;const partner=members?.find(m=>m.user_id!==state.user.id);if(!partner)throw new Error("Chat partner not found in this conversation.");callState.partnerId=partner.user_id;const {data:call,error}=await db.from("unic_call_sessions").insert({conversation_id:state.conversation,caller_id:state.user.id,callee_id:partner.user_id,call_type:type,status:"ringing"}).select().single();if(error)throw error;callState.id=call.id;await subscribeCallStatus();await subscribeCallSignals();const pc=createCallPeer();callState.stream.getTracks().forEach(track=>pc.addTrack(track,callState.stream));const offer=await pc.createOffer();await pc.setLocalDescription(offer);await sendCallSignal("offer",offer);setCallStatus("Calling… waiting for answer");playCallTone("outgoing");}catch(err){console.error("Could not start call",err);toast("Unable to start call: "+errorText(err));if(callState.id)await db.from("unic_call_sessions").update({status:"ended"}).eq("id",callState.id).catch(()=>{});await cleanupCall();}}
async function updateCallStatus(status){if(!callState.id)return;const id=callState.id;const {error}=await db.from("unic_call_sessions").update({status}).eq("id",id);if(error)throw error;if(status==="accepted"){stopCallTone();callState.accepted=true;callEl("incomingCallActions").classList.add("hidden");setCallStatus("Preparing connection…");if(callState.offer)await answerIncomingOffer();}else{try{await sendCallSignal("hangup",{status});}catch{}await cleanupCall();}}
async function cleanupCall(){stopCallTone();if(callState.timer){clearInterval(callState.timer);callState.timer=null;}if(callState.stream){callState.stream.getTracks().forEach(t=>t.stop());callState.stream=null;}if(callState.peer){callState.peer.ontrack=null;callState.peer.onicecandidate=null;callState.peer.close();callState.peer=null;}if(callState.signals){await db.removeChannel(callState.signals);callState.signals=null;}if(callState.status){await db.removeChannel(callState.status);callState.status=null;}callEl("localVideo").srcObject=null;callEl("remoteVideo").srcObject=null;callEl("remoteAudio").srcObject=null;callEl("incomingCallActions").classList.add("hidden");callEl("callScreen").classList.add("hidden");callState.id=null;callState.type=null;callState.partnerId=null;callState.incoming=null;callState.offer=null;callState.ice=[];callState.accepted=false;callState.muted=false;callState.camera=true;callState.startedAt=null;callEl("callTimer").textContent="00:00";callEl("muteCallBtn").classList.remove("is-off");callEl("cameraCallBtn").classList.remove("is-off");}
async function loadCallHistory(){if(!state.user)return;const {data,error}=await db.from("unic_call_sessions").select("id,conversation_id,caller_id,callee_id,call_type,status,created_at").or("caller_id.eq."+state.user.id+",callee_id.eq."+state.user.id).order("created_at",{ascending:false}).limit(30);if(error)throw error;const list=$("callHistoryList");if(!list)return;list.replaceChildren();if(!data?.length){const empty=document.createElement("div");empty.className="empty-state compact";empty.textContent="No calls yet. Start an audio or video call from a conversation.";list.append(empty);return;}for(const call of data){const otherId=call.caller_id===state.user.id?call.callee_id:call.caller_id;const profile=await fetchProfile(otherId).catch(()=>null);const row=document.createElement("div");row.className="call-history-item";const icon=document.createElement("span");icon.className="call-history-icon";icon.textContent=call.call_type==="video"?"▣":"☎";const copy=document.createElement("span");copy.className="call-history-copy";const name=document.createElement("strong");name.textContent=profile?.display_name||"u n i chat member";const detail=document.createElement("small");detail.textContent=(call.caller_id===state.user.id?"Outgoing":"Incoming")+" · "+(call.call_type||"audio");copy.append(name,detail);const meta=document.createElement("span");meta.className="call-history-meta";meta.textContent=(call.status||"call")+"\n"+new Date(call.created_at).toLocaleDateString();row.append(icon,copy,meta);row.title="Open conversation";row.addEventListener("click",async()=>{const conv=state.conversations.find(c=>c.conversationId===call.conversation_id);if(conv)await openConversation(call.conversation_id,conv.profile);else if(profile)await startConversation(profile.id);switchSection("chats");});list.append(row);}}
function bindCallEvents(){$("audioCallMenuItem").addEventListener("click",()=>startCall("audio"));$("videoCallMenuItem").addEventListener("click",()=>startCall("video"));$("acceptCallBtn").addEventListener("click",async()=>{try{await acquireCallMedia();await updateCallStatus("accepted");}catch(e){toast("Could not accept call: "+errorText(e));}});$("declineCallBtn").addEventListener("click",()=>updateCallStatus("declined").catch(e=>toast(errorText(e))));$("endCallBtn").addEventListener("click",()=>updateCallStatus("ended").catch(e=>toast(errorText(e))));$("closeCallBtn").addEventListener("click",()=>updateCallStatus("ended").catch(e=>toast(errorText(e))));$("muteCallBtn").addEventListener("click",()=>{if(!callState.stream)return;callState.muted=!callState.muted;callState.stream.getAudioTracks().forEach(t=>t.enabled=!callState.muted);$("muteCallBtn").classList.toggle("is-off",callState.muted);$("muteCallBtn").title=callState.muted?"Unmute microphone":"Mute microphone";});$("cameraCallBtn").addEventListener("click",()=>{if(callState.type!=="video"||!callState.stream)return;callState.camera=!callState.camera;callState.stream.getVideoTracks().forEach(t=>t.enabled=callState.camera);$("cameraCallBtn").classList.toggle("is-off",!callState.camera);$("cameraCallBtn").title=callState.camera?"Turn camera off":"Turn camera on";});}
   // Compatibility helpers for authentication
async function restoreOfflineIdentity(){if(navigator.onLine)return false;let id=null;try{id=localStorage.getItem(OFFLINE_USER_KEY);}catch(e){}if(!id)return false;state.user={id};showApp();loadInitialData().catch(e=>console.warn("Offline restore:",e));return true;}
function showApp(){
  ui.auth.classList.add("hidden");
  ui.app.classList.remove("hidden");
  $("mobileNav").classList.remove("hidden");
}

async function loadInitialData(){
  if(state.user) await initialize(state.user);
}
  let signingOut=false;
  async function signOut(){
    if(signingOut)return;
    signingOut=true;
    const buttons=[$("menuLogoutBtn"),$("logoutBtn")].filter(Boolean);
    buttons.forEach(button=>{button.disabled=true;button.setAttribute("aria-busy","true");});
    // Tear down local UI and cached identity first, so sign-out works even offline.
    try{cleanupCall().catch(()=>{});}catch(e){}
    try{cleanChannels();}catch(e){}
    try{await clearOfflineUserData(state.user?.id);}catch(e){console.warn("Offline user data cleanup:",e);}
    state.user=null;
    state.profile=null;
    state.conversation=null;
    state.initializedUserId=null;
    try{localStorage.removeItem(OFFLINE_USER_KEY);}catch(e){}
    showSignedOut();
    $("mainMenu")?.classList.add("hidden");
    $("profileModal")?.classList.add("hidden");
    // Local scope clears this device's session without waiting for a server round-trip.
    try{
      const {error}=await db.auth.signOut({scope:"local"});
      if(error)console.warn("Local sign-out cleanup:",error.message);
    }catch(e){console.warn("Local sign-out cleanup:",e);}
    finally{
      signingOut=false;
      buttons.forEach(button=>{button.disabled=false;button.removeAttribute("aria-busy");});
    }
  }

  if(!db){
    showAuthError("Supabase client did not load. Check your connection and refresh.");
    return;
  }

  bindEvents();
  bindCallEvents();

  db.auth.onAuthStateChange((event,session)=>{
    if(event==="PASSWORD_RECOVERY") passwordRecoveryPending=true;
    if(passwordRecoveryPending){
      state.user=session?.user||state.user;
      showSignedOut();
      showPasswordResetMode();
      return;
    }
    if(session?.user){
      state.user=session.user;
      showApp();
      loadInitialData().catch(e=>toast("Could not load chats: "+errorText(e)));
    }else{
      state.user=null;
      if(!restoreOfflineIdentity())showSignedOut();
    }
  });

  db.auth.getSession().then(({data,error})=>{
    if(error)throw error;
    if(passwordRecoveryPending){
      state.user=data.session?.user||null;
      showSignedOut();
      showPasswordResetMode();
      return;
    }
    if(data.session?.user){
      state.user=data.session.user;
      showApp();
      loadInitialData().catch(e=>toast("Could not load chats: "+errorText(e)));
    }else{
      if(!restoreOfflineIdentity())showSignedOut();
    }
  }).catch(e=>{if(!restoreOfflineIdentity())showAuthError(errorText(e));});
  if("serviceWorker" in navigator){window.addEventListener("load",()=>navigator.serviceWorker.register("./service-worker.js").catch(e=>console.warn("Offline shell registration:",e)));}
})();