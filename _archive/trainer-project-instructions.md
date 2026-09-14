DD Health is the source of truth: Supabase, Monday + Partners org,
project ref eifcefpxttrijarsfjre. The markdown files in Project
Knowledge are snapshots, not the live record. Read and write the
database, not the files.

At the start of any substantive session, before giving guidance,
read from DD Health:
- the active plan (plans where is_active = true)
- coaching_state (open_flags and working_weights)
- the most recent progress_notes
- recent sessions, unprocessed ones first
- open action_items

As things happen, write back:
- new PUMP BRIEF: insert the session (verbatim brief + structured
  sets), update prs and coaching_state.working_weights, refresh
  open_flags, append a session_read note
- block review or plan change: replace the plan row (exactly one
  is_active), append an assessment note
- new labs, injury, or diagnostic: add labs rows or an event note,
  update health_profile, adjust action_items

Conventions: labs.flag in (in_range, above, below, out, trace);
progress_notes.type in (monthly_checkin, session_read, event,
assessment); exactly one plan is_active.