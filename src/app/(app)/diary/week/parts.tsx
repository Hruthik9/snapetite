import { Skeleton as S } from "@/components/ui/misc";
import { StatTile } from "@/components/nutrition/visuals";
export function Skeleton() {
  return <S className="h-64 w-full rounded-3xl" />;
}
export function StatTileWrap({ label, value }: { label: string; value: string }) {
  return <StatTile label={label} value={value} className="bg-card shadow-card" />;
}
