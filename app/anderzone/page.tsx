import { Jersey_20, Press_Start_2P } from "next/font/google";
import AnderzoneApp from "@/app/components/anderzone/AnderzoneApp";

const bodyFont = Jersey_20({ subsets: ["latin"], weight: "400", variable: "--az-font-body", display: "swap" });
const displayFont = Press_Start_2P({ subsets: ["latin"], weight: "400", variable: "--az-font-display", display: "swap" });

export default function AnderzonePage() {
  return (
    <div className={`${bodyFont.variable} ${displayFont.variable}`}>
      <AnderzoneApp labelFont={bodyFont.style.fontFamily} />
    </div>
  );
}
