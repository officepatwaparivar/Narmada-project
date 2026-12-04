# Narmada Biodiversity Survey Tracking System

A mobile-first survey tracking system for 15 Narmada basin districts in Madhya Pradesh.

## Project status
- GitHub repository connected: `officepatwaparivar/Narmada-project`
- Supabase project: `Narmada project` (PostgreSQL 17, Mumbai region not selected; current region is ap-northeast-1)
- Core database schema created and verified.
- Application frontend, PIN authentication, team workflows, imports, and deployment are not yet complete.

## Core data model
- districts, janpads, teams, admin_settings
- district_assignments
- villages, village_tasks
- activity_logs

All public tables have Row Level Security enabled and direct anon/authenticated table access revoked. Application access must go through a trusted server-side API / Edge Function. Never expose a service-role key in browser code.

## Source data required
Import the original Narmada district/village PDF and the approved Excel workbook. The PDF is authoritative for district headings and highlighted previously surveyed villages. Do not guess OCR-uncertain names.

## Next steps
1. Add secure server-side PIN authentication and sessions.
2. Build Admin and five Team dashboards.
3. Import verified source data.
4. Add task tracking, audit logs, and Excel exports.
5. Deploy to a web host after the required project permission is available.
