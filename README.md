# u n i chat

Mobile-first messaging app hosted with GitHub Pages and backed by Supabase.

## Active backend

- Supabase project: `devtools-api`
- Project ref: `dchmgbhywyvprnhcjuma`
- API URL: `https://dchmgbhywyvprnhcjuma.supabase.co`
- Browser authentication uses the publishable key in `app.js`. Never put a service-role key in frontend code.
- The paused `u n i chat` Supabase project is not used or restored.

## Isolated database

All app-specific objects use the `unic_` prefix to keep this app separate from PulsePrep, ByteHarbor, JD IQ, GoalMind and SMS Monitor.

Tables include profiles, conversations, members, messages, reactions, receipts, attachments, statuses, calls, push subscriptions and blocked users. RLS is enabled on every `unic_` table.

Direct chats use `start_unic_direct_conversation`. Group creation uses the validated `create_unic_group` RPC, which adds the creator as owner and validates selected members.

Storage buckets:
- `unic-profile-pictures` — public profile images.
- `unic-status-media` — authenticated status media.
- `unic-chat-media` — authenticated chat media and documents.

## Current frontend features

- Email/password sign-in, registration and password recovery.
- Profiles, profile pictures, online presence and people search.
- Direct chats and group creation.
- Text messages, replies, delete-for-me and delete-for-everyone.
- Emoji reactions (❤️ 😂 👍) with realtime updates.
- Delivered/read indicators, including group read counts.
- Forward messages, including copying media attachments into the destination conversation.
- Image, video, voice-note and common document attachments (PDF, Word, Excel, PowerPoint, TXT and CSV).
- 24-hour text, image and video status updates with view tracking.
- Voice/video calls in one-to-one conversations.
- PWA install support and offline message caching.

## Still to implement or configure

- Group administration: rename groups, add/remove members, leave groups and transfer ownership.
- Server-side push delivery. Device subscriptions can be stored, but the `send-push` Edge Function and VAPID private-key secrets are not configured.
- TURN support may be needed for reliable calls on restrictive networks.
- End-to-end encryption is not implemented. Do not describe messages as end-to-end encrypted.

## Validation status

The isolated database tables, RLS policies, group-creation RPC, storage buckets and Realtime publication entries have been created. The frontend now targets the active project and has UI/code for the features listed above.

A real sign-up, two-account messaging session, group creation with multiple live accounts, attachment upload/download, forwarding and live call have not yet been tested. Test these flows before treating the app as production-ready.
