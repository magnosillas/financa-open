import {
  Baby, BookOpen, Briefcase, Car, Circle, Coffee, Dumbbell, Gift, HeartPulse, House, Music, PawPrint, Plane, ReceiptText, RefreshCw,
  MonitorPlay, Scissors, Send, ShoppingBag, ShoppingCart, Ticket, Utensils, Wallet, Wrench, type LucideIcon,
} from "lucide-react";
import type { Group, IconName } from "@/lib/categories";

export const ICON: Record<IconName, LucideIcon> = {
  cart: ShoppingCart, utensils: Utensils, car: Car, home: House, heart: HeartPulse, bag: ShoppingBag, sparkles: MonitorPlay, ticket: Ticket,
  book: BookOpen, paw: PawPrint, scissors: Scissors, receipt: ReceiptText, transfer: Send, wallet: Wallet, repeat: RefreshCw, circle: Circle,
  gift: Gift, baby: Baby, briefcase: Briefcase, dumbbell: Dumbbell, plane: Plane, wrench: Wrench, music: Music, coffee: Coffee,
};

export default function CategoryIcon({ group, small }: { group: Pick<Group, "icon" | "color">; small?: boolean }) {
  const Icon = ICON[group.icon] ?? Circle;
  return (
    <span className={`bubble ${small ? "sm" : ""}`} style={{ "--c": group.color } as React.CSSProperties} aria-hidden="true">
      <Icon size={small ? 15 : 19} />
    </span>
  );
}
