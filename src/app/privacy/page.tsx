import type { Metadata } from "next";
import Link from "next/link";
import { Header } from "@/components/layout/Header";
import { SUPPORT_EMAIL } from "@/lib/site";
import { BottomNavigation } from "@/components/layout/BottomNavigation";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "How ShopUg collects, uses and protects your information, and how to delete your account.",
  alternates: { canonical: "/privacy" },
};

const UPDATED = "4 December 2026";
const CONTACT = SUPPORT_EMAIL;

const sections: { title: string; body: React.ReactNode }[] = [
  {
    title: "Who we are",
    body: (
      <p>
        ShopUg is an online marketplace for products made in Uganda, available on the web and as an app for Android and
        iPhone. This policy explains what information we collect, why, and the choices you have.
      </p>
    ),
  },
  {
    title: "Information we collect",
    body: (
      <ul className="list-disc pl-5 space-y-1">
        <li>
          <strong>Account details</strong> — your name, email address and phone number, or your Google account name and
          email if you sign in with Google.
        </li>
        <li>
          <strong>Orders and delivery</strong> — items you buy, delivery address and location you enter, payment method
          (MTN Mobile Money, Airtel Money, card or cash) and the payment phone number. We do not store card numbers.
        </li>
        <li>
          <strong>Messages</strong> — chat messages, voice notes and photos you send to ShopUg support.
        </li>
        <li>
          <strong>Voice search</strong> — when you use the microphone to search, the short recording is sent to a speech
          service (your device&apos;s speech engine, Google Gemini or Sunbird AI) to turn it into text. We do not keep the
          recording.
        </li>
        <li>
          <strong>Live location during deliveries</strong> — riders share their GPS location while delivering so customers
          and ShopUg can follow the order. While your order is on its way, the tracking page shares your GPS location with
          your rider so they can find you (you can stop this at any time). Location is only read while the app is open.
        </li>
        <li>
          <strong>On your device</strong> — your sign-in, language, cart, wishlist and a copy of the catalogue are saved on
          your device so the app opens quickly. With your consent we also remember what you browse to suggest products.
        </li>
      </ul>
    ),
  },
  {
    title: "How we use it",
    body: (
      <ul className="list-disc pl-5 space-y-1">
        <li>To create your account, take payment and deliver your orders.</li>
        <li>To answer your messages and send order updates.</li>
        <li>To make search and voice search work in English and Ugandan languages.</li>
        <li>To keep the service secure and prevent fraud.</li>
      </ul>
    ),
  },
  {
    title: "Who we share it with",
    body: (
      <>
        <p>We never sell your information. We share only what is needed with:</p>
        <ul className="list-disc pl-5 space-y-1 mt-1">
          <li>Supabase — stores accounts, orders and messages securely.</li>
          <li>Google (Gemini AI, Google sign-in) and Sunbird AI — speech recognition, translation and sign-in.</li>
          <li>Mobile money providers (MTN, Airtel) — to process your payment.</li>
          <li>The rider delivering your order — your name, phone number and delivery location.</li>
        </ul>
      </>
    ),
  },
  {
    title: "Permissions the app asks for",
    body: (
      <ul className="list-disc pl-5 space-y-1">
        <li>
          <strong>Microphone</strong> — only for voice search and voice notes, and only while you are recording.
        </li>
        <li>
          <strong>Location</strong> — only while a delivery is in progress: riders share their position, and customers can
          share theirs with the rider.
        </li>
        <li>
          <strong>Photos / camera</strong> — only when you choose to attach a picture.
        </li>
        <li>
          <strong>Notifications</strong> — to tell you when ShopUg replies to your messages.
        </li>
      </ul>
    ),
  },
  {
    title: "Keeping and deleting your data",
    body: (
      <p>
        We keep your information while your account is open. You can delete your account at any time in the app under{" "}
        <Link href="/settings" className="text-emerald-700 font-semibold underline">
          Account → Delete my account
        </Link>
        . This permanently removes your profile, messages, saved details and order history. You can also contact{" "}
        {CONTACT ? (
          <a href={`mailto:${CONTACT}`} className="text-emerald-700 font-semibold underline">
            {CONTACT}
          </a>
        ) : (
          <Link href="/chat" className="text-emerald-700 font-semibold underline">
            ShopUg support in the in-app chat
          </Link>
        )}{" "}
        to ask us to delete it for you.
      </p>
    ),
  },
  {
    title: "Children",
    body: <p>ShopUg is not directed at children under 13, and we do not knowingly collect their information.</p>,
  },
  {
    title: "Contact",
    body: (
      <p>
        Questions about privacy? Contact{" "}
        {CONTACT ? (
          <a href={`mailto:${CONTACT}`} className="text-emerald-700 font-semibold underline">
            {CONTACT}
          </a>
        ) : (
          <Link href="/chat" className="text-emerald-700 font-semibold underline">
            ShopUg support in the in-app chat
          </Link>
        )}
        . We may update this policy; the date above shows the latest version.
      </p>
    ),
  },
];

export default function PrivacyPage() {
  return (
    <div className="min-h-screen flex flex-col bg-gray-50 pb-20 md:pb-0">
      <Header />
      <main className="flex-1 max-w-3xl w-full mx-auto px-4 py-6">
        <h1 className="text-2xl font-black text-gray-900">Privacy Policy</h1>
        <p className="text-xs text-gray-500 mt-1 mb-5">Last updated {UPDATED}</p>
        <div className="space-y-4">
          {sections.map((s) => (
            <section key={s.title} className="bg-white border border-gray-200 rounded-2xl p-5 text-sm text-gray-700 leading-relaxed">
              <h2 className="text-base font-black text-gray-900 mb-2">{s.title}</h2>
              {s.body}
            </section>
          ))}
        </div>
      </main>
      <BottomNavigation />
    </div>
  );
}
