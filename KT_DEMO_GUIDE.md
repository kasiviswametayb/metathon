# MetaMate — KT & Live Demo Presentation Guide

## 1. What Is MetaMate? (30-Second Pitch)
**MetaMate** is an AI-powered live product demo assistant.  
Instead of waiting days for a sales call, a customer requests a demo, gets a private room link, and joins a live interactive session where an **AI guide walks through the real product on screen, clicks through features, and answers questions by voice**. Whenever a question needs a human (like custom pricing or special requests), MetaMate automatically invites a **Sales teammate into the exact same call**.

---

## 2. The 4 Roles in Plain Terms
1. **Prospect (Customer):** No login needed. Submits a request form, opens their private room link, watches the live product walkthrough, and asks questions by typing or speaking.
2. **Admin:** Logs in to add product websites (so MetaMate learns them), manage team users, and run or monitor scheduled demo requests.
3. **Sales Teammate:** Logs into the Sales panel. When a customer asks for a human or a custom quote, Sales sees a live alert bar and clicks **Accept & Join Call** to jump into the customer's room and video call.
4. **Product Team:** Views post-call reports and analytics to see what customers asked most, where they got stuck, and what features they cared about.

---

## 3. How the Flow Works (Step by Step)

### Step 1: Teach MetaMate a Product (Admin Setup)
- The Admin enters a product name and website URL (for example, our **ShopEase** e-commerce website).
- MetaMate opens the website in a real browser, reads its pages, buttons, and workflows, and uses AI to summarize the product features.

### Step 2: Customer Books a Demo
- On the product website, the visitor clicks **Book Live Demo**, which opens MetaMate's request page.
- They enter their name, email, and choose the product.
- MetaMate schedules the room (automatically every few minutes via background scheduler, or instantly via **Join now** / Admin **Run scheduler now**) and sends the customer a private meeting link.

### Step 3: Inside the Live Demo Room
When the customer opens their meeting link:
- **Left / Main Screen (Live Product View):** Shows the real website running live in a browser controlled by MetaMate.
- **Right Side (AI Guide & Chat):** Shows the MetaMate avatar, voice controls (**Mic** & **Voice out**), and chat box.
- **One Click to Start:** The customer clicks **Start Demo with Voice** (this enables browser voice audio), and MetaMate immediately starts a guided tour—opening pages, showing captions, and explaining each screen out loud.

### Step 4: Asking Questions Live
- The customer can interrupt anytime by typing a question or clicking **Mic** to speak.
- MetaMate understands the question, performs real actions on the live website (opening pages, clicking buttons, scrolling), updates the screen, and speaks the answer.

### Step 5: Seamless Human Handoff (Same Call!)
- If the customer clicks **Request teammate** or asks something requiring a human (such as custom pricing, bulk discounts, or talking to a team member):
  1. MetaMate checks which Sales teammate is available and sends an invite.
  2. The **Video Call** panel opens automatically inside the room (no extra login popup).
  3. On the Sales teammate's dashboard, a **Live teammate request** banner pops up—Sales clicks **Accept & Join Call** and joins the exact same customer room and video call.
  4. Once a teammate is invited/joined, the **Request teammate** button hides automatically.

### Step 6: End Call & Automatic Report
- Either the customer clicks **Leave / End call** or Sales clicks **End meeting**.
- MetaMate closes the live browser session, generates an AI summary report (features shown, customer needs, sentiment, open questions, and business next steps), emails it out, and saves it in **Reports** and **Analytics**.

---

## 4. Simple Architecture Summary (For KT Slides)

| Part | What It Does | Powered By |
|---|---|---|
| **Website Learning & Live Control** | Opens the real product site, learns pages/buttons, and clicks/scrolls live | **Playwright** (real browser) |
| **AI Brain** | Plans walkthroughs, decides which action to take, answers questions, writes reports | **Google Gemini** (with offline `DEMO MODE` fallback) |
| **Voice** | Listens to customer speech and speaks AI replies aloud | **Browser Web Speech API** |
| **Video Call** | Lets customer and Sales teammate talk face-to-face in the same room | **Jitsi Meet** (`meet.element.io`) |
| **Scheduling & Alerts** | Schedules pending demo requests and emails room/invite links | **Node Cron + Nodemailer (SMTP)** |
| **App & Data** | Web dashboard, role-based access, and local database storage | **React + Express + SQLite** |

---

## 5. Live Presentation Demo Script (2 Minutes)

1. **Show Setup (15 sec):** Open Admin → **Agents** → show the scraped e-commerce agent (`Ready` + extracted features).
2. **Book Demo (20 sec):** Click **Book Live Demo** on the e-commerce site → fill Name & Email on `/request` → submit (and run scheduler / click **Open room**).
3. **AI Walkthrough & Voice (30 sec):** Open the `/meet/...` link in an **Incognito** window → click **Start Demo with Voice** → show MetaMate navigating pages and speaking aloud.
4. **Interactive Control (20 sec):** Ask *"Show me how to add a product to cart"* or *"Open the admin dashboard"* → point out the live browser screen updating in real time.
5. **Human Handoff (25 sec):** Click **Request teammate** → switch to the Sales browser window logged in as `sales@metamate.local` → click **Accept & Join Call** on the top banner → show both customer and Sales in the same room & video call.
6. **Report & Analytics (10 sec):** Click **End meeting** → show the generated post-call report and **Analytics** dashboard.
