# PulseLine US — ১০০% ফ্রিতে লাইভ ও আজীবন চ্যাট হিস্ট্রি সেভ রাখার সবচেয়ে সহজ গাইড

তোমার পুরো সিস্টেমের সব লজিক, **১০০০টা আইডি-পাসওয়ার্ড**, **সর্বোচ্চ ১০টা নন-ডিলিটেবল ইউএস নম্বর**, **৩০-৩৫% রিপ্লাই রেট (১০-১৫টা লম্বা চ্যাট + ১৫-২০টা busy/tomorrow অজুহাত)**, **বিপরীত জেন্ডার ইউএস রিপ্লাই (ছেলে বললে মেয়ে, মেয়ে বললে ছেলে)** এবং **মানুষের মতো ১ মিনিট / ৫ মিনিট / ২০ মিনিট ডিলে ওয়ার্কফ্লো** কোডের ভেতরেই বিল্ট-ইন করে দেওয়া হয়েছে।

---

## মাত্র ৩ ধাপে ১০০% ফ্রিতে লাইভ করার সবচেয়ে সহজ উপায়

### ধাপ ১: ফ্রি ডাটাবেজ খোলা (Supabase — ২ মিনিট)
1. [supabase.com](https://supabase.com)-এ গিয়ে ফ্রি অ্যাকাউন্ট খুলে **New Project** বানাও।
2. বাম পাশের মেনু থেকে **SQL Editor** → **New Query**-তে যাও।
3. এই ফোল্ডারের `supabase_schema.sql` ফাইলের পুরো কোড কপি করে ওখানে পেস্ট করে **Run** চাপো।
4. এবার **Project Settings → API** থেকে এই ২টা জিনিস কপি করে রাখো:
   - `Project URL` (`SUPABASE_URL`)
   - `service_role` secret key (`SUPABASE_SERVICE_KEY`)

### ধাপ ২: GitHub-এ কোড আপলোড (১ মিনিট)
1. [github.com/new](https://github.com/new)-এ গিয়ে `pulseline-us` নামে একটা **Private Repository** খোলো।
2. এই ফোল্ডারে (`e:\new year\us-pulse-connect`) গিট অলরেডি রেডি করা আছে—শুধু তোমার রিপোজিটরির লিংক দিয়ে push করো (অথবা GitHub Desktop / ওয়েব আপলোড দিয়ে ফাইলগুলো আপলোড করো)।

### ধাপ ৩: Vercel-এ ফ্রি লাইভ হোস্টিং (১ মিনিট)
1. [vercel.com](https://vercel.com)-এ GitHub দিয়ে ফ্রি লগইন করে **Add New → Project** থেকে `pulseline-us` রিপোজিটরি ইমপোর্ট করো।
2. **Environment Variables** অংশে এই ২টা ভ্যারিয়েবল বসাও:
   - `SUPABASE_URL` = তোমার Supabase Project URL
   - `SUPABASE_SERVICE_KEY` = তোমার Supabase `service_role` key
   - *(ঐচ্ছিক)* `GEMINI_API_KEY` = Google AI Studio ([aistudio.google.com](https://aistudio.google.com)) থেকে নেওয়া ফ্রি API Key (না দিলেও কোডের ভেতরের বিল্ট-ইন ইউএস পারসোনা ইঞ্জিন অটোমেটিক কাজ করবে!)
3. **Deploy** চাপলেই ৩০ সেকেন্ডে তোমার লাইভ লিংক (`https://pulseline-us.vercel.app`) রেডি!

---

## লগইন তথ্য
- **১০০০ ইউজার আইডি ও পাসওয়ার্ড:** এই ফোল্ডারের `credentials_1000.csv` (Excel-এ খোলার জন্য) এবং `credentials_1000.txt` ফাইলে সব ১০০০টা আইডি (`PL-0001` থেকে `PL-1000`) ও পাসওয়ার্ড দেওয়া আছে।
- **তোমার গোপন মাস্টার অ্যাডমিন লগইন:**
  - **Account ID:** `ADMIN-MASTER`
  - **Password:** `PulseAdmin2027!`
  *(এটা দিয়ে লগইন করলে উপরে **Admin** বাটন পাবে—সেখান থেকে কুইক টেস্ট মোড / রিয়েল হিউম্যান মোড বদলানো ও ১০০০ আইডি সার্চ/কপি করা যাবে।)*
