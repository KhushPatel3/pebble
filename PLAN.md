# Planner design

## Goals
Personal auto-scheduling on top of the wall. No team meetings, no booking links.

## Inputs
Open tasks/checklists with an estimate, habits with an estimate (n sessions a week), busy times (Google events and manual ones), working hours, lunch, buffer, locked blocks.

## Algorithm (scheduler.js)
1. Free time per day = working window - lunch - busy (padded by buffer) - locked blocks.
2. remaining = estimate * k - spent.
3. slack = free minutes before deadline - remaining. Tasks with slack < one day's window go first; then priority, due date, slack.
4. Keep earlier future blocks that are still valid (stability). If that makes anything late, replan from scratch.
5. Greedy earliest fit, chunks between min and max block length. Leftover before the deadline is reported as late and placed after it if possible.
6. Habits: distinct days until the weekly quota is met. Focus time fills the weekly target last.

## When it replans
Only when the signature of the inputs changes, or on "Replan".

## Google Calendar
Browser token flow (Google Identity Services), scope calendar.events, primary calendar. Wall events carry private extended properties; moving one in Google locks it at the new time.

## Limits
Greedy, not optimal. Syncs only while the app is open. Deleting a wall event in Google does not remove the task, so it is written again.
