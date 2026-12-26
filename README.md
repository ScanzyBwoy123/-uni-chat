# u n i chat

A mobile-first messaging web app hosted from GitHub Pages and backed by Supabase.

## Active backend

The frontend now connects to the active Dangote Supabase project:

- Project ref: `dchmgbhywyvprnhcjuma`
- API URL: `https://dchmgbhywyvprnhcjuma.supabase.co`
- Browser authentication uses the project's publishable key in `app.js`. Never place a service-role key in browser code.

The previously paused `u n i chat` Supabase project is not used or restored.

## Isolated database

All app-specific database objects use the `unic_` prefix so they remain separate from PulsePrep, ByteHarbor, JD IQ, GoalMind and SMS Monitor.

- `unic_profiles`
- `unic_conversations`, `unic_conversation_members`
- `unic_messages`, `unic_message_user_hides`
- `unic_message_reactions`, `unic_message_receipts`, `unic_attachments`
- `unic_status_updates`, `unic_status_views`
- `unic_call_sessions`, `unic_call_signals`
- `unic_push_subscriptions`, `unic_blocked_users`

Row Level Security is enabled on every `unic_` table. Signup creates the user's profile through an auth trigger. Direct chats are created by the `start_unic_direct_conversation` RPC.

Storage buckets are isolated as `unic-profile-pictures`, `unic-status-media` and `unic-chat-media`. Profile photos are public; chat and status media use authenticated access and signed URLs.

## Current frontend features

- Email/password sign-in, registration and password recovery
- Profiles, profile photos, online presence and people search
- Direct and group conversations, text messages, replies, delete-for-me and delete-for-everyone\n- Message reactions (❤️ 😂 👍) with realtime updates\n- Delivered/read receipt indicators, including group read counts
- Image/video attachments and voice notes
- 24-hour text, image and video status updates with view tracking
- Voice/video calling with WebRTC signalling and call history
- PWA install support and offline message caching

## Still to implement or configure

- Group-chat creation and administration UI
- Message reactions, delivered/read receipts, forwarding and richer attachment/document handling
- Server-side push delivery. Device subscriptions can be stored, but this project does not yet have the `send-push` Edge Function or its VAPID private-key secrets.
- Reliable calls on restrictive networks may require a TURN service; the current browser code uses public STUN servers only.
- End-to-end encryption is not implemented. Do not describe messages as end-to-end encrypted.

## Validation

The isolated tables, RLS policies and storage buckets have been created in the active project. Group creation is handled by a security-definer RPC that validates selected users and adds the creator as owner. Reactions and read receipts are included in Supabase Realtime. The frontend has been switched from the paused project to the active project and its table/bucket references have been updated.

A real account sign-in, media upload, two-device message exchange, push delivery and live WebRTC call have not yet been tested. Complete those tests before treating the app as production-ready.
