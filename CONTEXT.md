# Couple Points

This context describes the product language for a private long-distance couple app centered on tasks, points, and redeemable rewards.

## Language

**Watercolor Storybook Background**:
The preferred Today Hub background style: soft watercolor, pastel pink and cream, with bunny-and-duck plush toys, flowers, and a small gift memory as gentle private signals.
_Avoid_: Brand logos, cigarette packs, smoking warnings, cluttered product still life, high-saturation pink overload

**Couple Points**:
Points earned and spent by the two partners through completed tasks and reward orders. The tone should feel like an adult couple's private reward system, not a student habit tracker.
_Avoid_: Study points, homework points, score

**Partner**:
One of exactly two people who use the app in the first version. The app is intentionally private to the couple and does not model groups, teams, or multiple couples.
_Avoid_: Generic user, member group, team member

**Partner Nickname**:
The affectionate in-app names for the two Partners. The first known nicknames are "小马" for the owner and "鸭鸭" for the partner.
_Avoid_: Generic account names when a private nickname is known

**Partner Binding**:
The fixed association between the two Partners and their WeChat OpenIDs. The app should not include invitations, registration, or support for additional people in the first version.
_Avoid_: Invite flow, public sign-up, multi-user onboarding

**Private Gate**:
The warm screen shown when an unknown OpenID opens the app. It should explain that the space is private and expose the current OpenID for binding, without feeling like a technical error.
_Avoid_: Raw error page, public onboarding

**Couple Profile**:
The code-maintained configuration for the two Partners, their preferences, Special Dates, default Task Templates, and default Rewards. The first version should not include an in-app admin editor.
_Avoid_: Admin dashboard, editable public profile

**Point Account**:
One Partner's separate Couple Points balance. Partners can see each other's points, but each Partner spends only from their own Point Account.
_Avoid_: Shared wallet, pooled points

**Our Points**:
The couple-facing view of both Partners' Point Accounts. It should feel shared and warm without implying a competitive ranking.
_Avoid_: Leaderboard, ranking

**Point History**:
The visible history of Couple Points changes, including task confirmations, Bonus Entries, Reward redemptions, and canceled order returns. It should appear as "积分明细" rather than a technical ledger.
_Avoid_: Hidden balance mutation, audit log as UI copy

**Memory Record**:
Historical app activity that should be kept indefinitely because it can become part of the couple's shared story, not just operational data.
_Avoid_: Automatic cleanup by default

**Memory Attachment**:
An optional future image or screenshot attached to a Memory Record, such as a delivery screenshot or flower photo. The first version should reserve room for this idea but not require uploads.
_Avoid_: Blocking core flows on image storage

**Warm Cute Style**:
The visual and written tone for the app: soft, warm, affectionate, and cute, while still practical for two working adults in a long-distance relationship.
_Avoid_: Generic admin UI, student tracker tone, cold productivity app

**Today Hub**:
The first functional screen after the warm entry page. It shows today's tasks, pending confirmations, Bonus Entry access, reward actions, and both partners' current points.
_Avoid_: Directly opening into a raw task list

**Warm Entry**:
The affectionate entry screen before the Today Hub. It should create a sense of entering the couple's private space without blocking normal use after the app is already open.
_Avoid_: Mandatory splash that slows every action

**Main Navigation**:
The first version's bottom navigation: "今日", "任务", "奖励", and "我们". These names replace the template's task, market, and storage framing.
_Avoid_: 商城, 仓库, 积分榜 as primary navigation

**Task**:
A promise or action one partner can complete for points after the other partner confirms it. Tasks should fit working adults and long-distance relationship routines.
_Avoid_: Assignment, homework, study task

**Task Performer**:
The Partner expected to complete a Task. The Task Performer earns the points after the other Partner confirms completion.
_Avoid_: Assignee as a visible UI term

**Task Confirmer**:
The other Partner who confirms that a submitted Task is complete. The Task Confirmer does not earn the points for that Task.
_Avoid_: Manager, reviewer, teacher

**Task Template**:
A reusable preset that can quickly create a new Task, such as "早点休息" or "分享今天的小事". The first version uses templates for quick re-creation instead of automatic recurring tasks.
_Avoid_: Automatic recurrence, daily homework

**Reward**:
Something one partner can request by spending Couple Points, such as milk tea, snacks, food delivery, flowers, or a larger gift.
_Avoid_: Commodity, product, school prize

**Reward Library**:
The shared set of Rewards either Partner can create and redeem from. A Reward has a fulfiller who is expected to handle Reward Orders for it.
_Avoid_: One-sided store, admin-only catalog

**Reward Fulfiller**:
The Partner expected to handle a Reward Order, such as buying milk tea or arranging flowers. The Reward Fulfiller does not spend points for that order.
_Avoid_: Merchant, seller, delivery staff

**Pending Fulfillment**:
A reward order that has been redeemed but not yet handled or completed by the other partner. It belongs inside the Reward area rather than as a separate storage tab.
_Avoid_: Warehouse, inventory, storage

**Reward Order**:
A request to redeem a Reward with Couple Points. A Reward Order moves through pending, accepted, completed, or canceled; canceled orders return the reserved points.
_Avoid_: Real delivery order, warehouse item

**In-App Reminder**:
A visible reminder inside the app for pending confirmations, pending Reward Orders, and received Bonus Entries. The first version should rely on In-App Reminders before adding WeChat subscription messages.
_Avoid_: Blocking the first version on external notification setup

**Small Reward**:
An everyday redeemable reward that can be handled remotely, usually food or drink such as milk tea, coffee, snacks, fruit, or delivery.
_Avoid_: Hug coupon as a primary reward

**Reward Preference**:
Optional order details for a Small Reward, such as item, brand, size, sweetness, ice level, notes, and preferred time.
_Avoid_: Required full delivery checkout

**Delivery Window**:
A flexible preferred time for a Small Reward, such as an hour slot or a natural phrase like "下班后". It should feel like scheduling a treat, not managing exact logistics.
_Avoid_: Precise courier tracking, minute-level delivery time

**Favorite Reward**:
A Reward option that is prioritized because it matches a Partner's known preferences. Favorite Rewards should appear before generic options in the Reward flow.
_Avoid_: Flat unsorted catalog

**Scenario-First Reward Browsing**:
The Reward Library is organized by real care scenarios, such as desserts, meals, period care, after-work treats, snacks, and flowers. Favorite Rewards are boosted within these scenarios instead of replacing the broader catalog.
_Avoid_: Showing only known favorites, flat generic food list

**Favorite Reward Aggregation**:
The "偏爱" category is an aggregated view of Rewards tagged as "鸭鸭爱吃". A Reward can appear in both its scenario category and the Favorite Reward view without being duplicated in the underlying Reward Library.
_Avoid_: Maintaining separate duplicate rewards only for favorites

**Reward Category**:
A browsable group in the Reward Library. Reward Categories should support a polished category experience with primary groups, secondary filters, and visual reward cards rather than a long flat list.
_Avoid_: Plain full-list catalog, careless "随便哄哄" category

**Care Package**:
A gentle Small Reward category for drinks, snacks, fruit, coffee, and other everyday treats. It should feel attentive rather than perfunctory.
_Avoid_: 随便哄哄

**Reward Visual**:
A small image or icon that makes a Reward feel concrete and recognizable in the Reward Library. The first version should use a unified cute illustration style rather than brand logos.
_Avoid_: Pure text-only reward cards, trademark-heavy UI

**Reward Menu**:
The Reward browsing experience should feel like Duck Duck's private cute menu: a watercolor header, a compact scenario rail, concrete illustrated reward cards, and a right-side browsing area that can scroll through more items without making the left rail feel empty.
_Avoid_: Cramped two-column catalog, overlapping filters, text-only markers, stretching the rail into large empty space

**Reward Note Sheet**:
The preference form opened from a Reward card. It should feel like a small order note with quick chips for common drink and meal preferences, plus room for free-form notes to Little Horse.
_Avoid_: Plain technical form, required full checkout, only raw text inputs for common choices

**Duck Duck Avoid List**:
Duck Duck's confirmed food avoids and broader ordering cautions. Rewards, Reward Menu filtering, and Reward Note Sheet defaults must respect it: clearly conflicting rewards should not be shown, while broad customizable food entries should remind Little Horse to avoid disliked ingredients without turning the menu into a warning list.
_Avoid_: Showing confirmed disliked food as a reward, making Duck Duck retype known avoids every time, displaying a prominent avoid-list panel in the cute menu

**Special Date**:
A meaningful date for the couple, such as birthdays, anniversaries, flower memories, or Qixi. Special Dates can influence reminders, homepage cards, and suggested Big Rewards.
_Avoid_: Generic calendar event

**Special Date Reminder**:
A light reminder for upcoming Special Dates, shown in the Today Hub or "我们" area. The first version should show meaningful dates and simple countdowns without becoming a full calendar.
_Avoid_: Complex calendar system, generic schedule manager

**Big Reward**:
A higher-value reward that requires saving points over time, such as flowers, a planned date, or a larger gift.
_Avoid_: One-day impulse reward

**Confirmation**:
The other partner's approval that turns a submitted task into earned points. Points should not be awarded until confirmation.
_Avoid_: Automatic credit for submitted tasks

**Bonus Entry**:
A direct point award one partner gives the other for something that already happened, without creating a task first. A Bonus Entry must be positive, must include a reason, and should be presented in the UI as "今天夸夸 TA".
_Avoid_: Penalty, deduction, self-awarded points

**Period Care**:
A care scenario for buying warm drinks, gentle meals, supplies, and comfort items during 鸭鸭's period. Period Care should not be framed as a point-spending reward and must not deduct Couple Points.
_Avoid_: Medical claims, medicine recommendations, making period care feel like a transaction

**Care Order**:
A non-point-spending order for Period Care or discomfort care. Either 小马 or 鸭鸭 can create a Care Order, its fulfiller is 小马, and it uses the same operational states as a Reward Order while showing warmer care-specific copy.
_Avoid_: Deducting Couple Points, making care depend on earning points first
