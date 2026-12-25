import { getSettings } from "@/lib/admin";
import { AdminPage, Card } from "../ui";
import { SignupModeForm } from "./signup-mode-form";

export const metadata = { title: "Settings" };

async function Settings() {
  const { signup_mode } = await getSettings();
  return <Card title="New sign-ups"><SignupModeForm key={signup_mode} mode={signup_mode} /></Card>;
}

export default function SettingsPage() {
  return <AdminPage title="Settings"><Settings /></AdminPage>;
}
