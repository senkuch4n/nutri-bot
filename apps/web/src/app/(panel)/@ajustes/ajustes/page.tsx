import { MorphDialogContentReady } from "@/components/primitives/morph-dialog";
import SettingsScreen from "../../ajustes/settings-screen";

export const dynamic = "force-dynamic";

export default function SettingsPage() {
  return (
    <>
      <MorphDialogContentReady />
      <SettingsScreen />
    </>
  );
}
