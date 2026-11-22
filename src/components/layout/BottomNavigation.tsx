"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, LayoutGrid, ShoppingCart, MessageCircle, LogIn, User } from "lucide-react";
import { useCart } from "@/context/CartContext";
import { useAuth } from "@/context/AuthContext";
import { useChatUnread } from "@/context/ChatUnreadContext";

export const BottomNavigation: React.FC = () => {
  const pathname = usePathname();
  const { totalItems } = useCart();
  const { user } = useAuth();
  // Customer: unread messages · Admin: number of people waiting for a reply
  const { unread } = useChatUnread();

  // Exactly the five required destinations with in-app WhatsApp Chat
  const navItems = [
    {
      name: "HOME",
      href: "/",
      icon: Home,
      isActive: pathname === "/",
    },
    {
      name: "CATEGORIES",
      href: "/categories",
      icon: LayoutGrid,
      isActive: pathname.startsWith("/categories"),
    },
    {
      name: "CART",
      href: "/cart",
      icon: ShoppingCart,
      isActive: pathname === "/cart",
      badge: totalItems,
    },
    {
      name: "CHAT",
      href: "/chat",
      icon: MessageCircle,
      isActive: pathname.startsWith("/chat"),
      badge: user ? unread : 0,
    },
    {
      // Signed out → Sign In; signed in (customers and admin) → Account
      name: !user ? "SIGN IN" : "ACCOUNT",
      href: "/settings",
      icon: !user ? LogIn : User,
      isActive: pathname === "/settings" || pathname.startsWith("/account"),
    },
  ];

  // Chat is full-screen for a smooth experience — no bottom bar there
  if (pathname.startsWith("/chat")) return null;

  return (
    <nav
      className="md:hidden fixed bottom-0 left-0 right-0 z-50 bg-white border-t border-gray-200 shadow-[0_-2px_10px_rgba(0,0,0,0.06)] pb-safe transition-all"
      aria-label="Mobile Bottom Navigation"
    >
      <div className="flex items-center justify-around h-16 max-w-md mx-auto px-2">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = item.isActive;

          return (
            <Link
              key={item.name}
              href={item.href}
              className={`flex-1 min-w-0 flex flex-col items-center justify-center py-1 relative transition-colors ${
                active ? "text-emerald-700" : "text-gray-800 hover:text-gray-900"
              }`}
            >
              <div className="relative">
                <Icon
                  size={22}
                  strokeWidth={active ? 2.3 : 1.8}
                  className={`transition-transform duration-150 ${active ? "scale-105" : ""}`}
                />
                {/* Live numerical cart badge */}
                {typeof item.badge === "number" && item.badge > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[18px] h-[18px] bg-red-600 text-white text-[10px] font-extrabold rounded-full px-1 flex items-center justify-center shadow-xs animate-in zoom-in-75">
                    {item.badge}
                  </span>
                )}
              </div>
              <span
                className={`block w-full text-center truncate px-0.5 text-[10px] mt-1 font-semibold tracking-tight uppercase leading-none ${
                  active ? "text-emerald-700 font-bold" : "text-gray-700"
                }`}
              >
                {item.name}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
};
