# Questions for the MWO admin

Use this list in the meeting with whoever prepares the duty arrangement sheets.
Write the answers in the last column. Once an answer is confirmed, move it to the Confirmed table
in `docs/rules.md` and remove the matching entry from `docs/assumptions.md`.

"Rules #" refers to the numbered open questions in `docs/rules.md`.

## Bring to the meeting

- The two duty arrangement sheets (dated 28 and 29 Oct 2026) to walk through.
- The demo or a roster grid sketch, so they can react to something concrete.

## Ask them for

- The last 2 to 3 months of duty arrangement sheets. We will use them to test the cover suggestions.
- The current staff list with designations and batches.
- Any written leave or duty rules they follow.

## A. Roster cycle and batches

| ID | Question | Why it matters | Rules # | Answer |
|---|---|---|---|---|
| A1 | What is a batch, and how many are there? Does each batch run the same cycle starting on a different day? | Roster generation | 1 | |
| A2 | Confirm the cycle E, M, E, M/N, -, N, -, OFF: is the order right, and is it 8 days long? | Roster generation | 2 | |
| A3 | What does M/N mean? Morning or Night by choice, or both in one day? | Roster generation | 2 | |
| A4 | What is the difference between "-" and OFF? Is "-" a rest day after night duty and OFF the weekly off? | Who can be called in | 2 | |
| A5 | Do all designations follow the same cycle, or does it differ for Meteorologists, Scientific Assistants and MTS? | Roster generation | | |
| A6 | Who decides a person's batch and start day, and when does it change? | Admin screens | | |

## B. Shifts and staffing

| ID | Question | Why it matters | Rules # | Answer |
|---|---|---|---|---|
| B1 | What are the timings of M, E, N, MJ, EJ and D1? | Rest rules, display | | |
| B2 | What is the minimum number of people on each shift, per designation? | Staffing check, solver | 3 | |
| B3 | Can one designation cover another (for example a Meteorologist for a Scientific Assistant)? | Solver | 5 | |
| B4 | What are the rest rules? Can M follow N? Is there a limit on consecutive nights or duties per week? | Validation | 4 | |
| B5 | Is overtime tracked or paid? What does "O.T arrangement" in the sheet title cover? Is there a monthly cap? | Workload fairness | | |
| B6 | Does staffing change on weekends or holidays? | Staffing check | | |

## C. Juhu and special duties

| ID | Question | Why it matters | Rules # | Answer |
|---|---|---|---|---|
| C1 | What are MJ, EJ and D1? Is Juhu a separate unit with its own staff, or shared with MWO? | Duty codes, data model | 6 | |
| C2 | What does "in place of Forecast" mean on the sheets? | Sheet generator | 7 | |
| C3 | Who can work at Juhu? Can one person do MWO and Juhu on the same day? (On the 28 Oct sheet, one person's Juhu EJ was cancelled while she was on E at MWO.) | Validation | 6 | |
| C4 | Are there other duty codes that do not appear in the two sheets? | Duty codes | 6 | |

## D. Leave and attendance

| ID | Question | Why it matters | Rules # | Answer |
|---|---|---|---|---|
| D1 | Which leave types are in use? What is "CH" in the attendance list? | Leave model | 8 | |
| D2 | Who approves leave, and how is it requested today (paper, email, WhatsApp)? | Leave workflow | | |
| D3 | Is leave already tracked in another IMD system? Should we read from it instead of entering it again? | Integration | 10 | |
| D4 | Are leave balances tracked per person? Where? | Leave balances | | |
| D5 | When leave is approved, does the vacated duty always need cover? | Solver trigger | | |
| D6 | How is attendance recorded today, and who marks it? | Attendance page | | |

## E. Swaps and cover

| ID | Question | Why it matters | Rules # | Answer |
|---|---|---|---|---|
| E1 | Walk us through the swap between Aarti Thakur and Avinash Sarvekar for the N duties on 30 and 31 Oct: who asked, and who approved? | Swap flow | | |
| E2 | How do you choose who covers a gap? What do you check? | Solver rules | | |
| E3 | Are swaps repaid? Is it tracked, and for how long? | Swap ledger | | |
| E4 | When someone works on a rest day or weekly off, how is the compensatory leave granted? | Ledger, leave | | |
| E5 | Can staff agree swaps among themselves, or only through the admin? | Workflow | | |

## F. Process and approval

| ID | Question | Why it matters | Rules # | Answer |
|---|---|---|---|---|
| F1 | How far ahead is a duty arrangement made? The sheets cover 1 to 3 days. How often are there last-minute changes? | Workflow | | |
| F2 | Who signs ("For Head")? Who has to approve a change? | Approval step | | |
| F3 | How do staff receive the sheet today (notice board, WhatsApp, email)? | Notifications | | |
| F4 | What goes wrong most often right now? | Priorities | | |
| F5 | How long does it take to prepare one sheet? | Success measure | | |

## G. Notifications, hosting and data

| ID | Question | Why it matters | Rules # | Answer |
|---|---|---|---|---|
| G1 | Which channels are allowed for notifying staff (email, SMS, WhatsApp)? | Notifications | 9 | |
| G2 | Is there an approved server or hosting? Are there security or data policies for staff personal data? | Deployment | 9 | |
| G3 | Should sheets and the app be in English, Hindi, or both? | Interface | | |
| G4 | Who will be the admin users, and how many? | Roles | | |

## H. Pilot

| ID | Question | Why it matters | Rules # | Answer |
|---|---|---|---|---|
| H1 | Which batch or month could we run in parallel with Excel as a pilot? | Pilot plan | | |
