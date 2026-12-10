import { Link } from "react-router-dom";
import { Button } from "@/shared/ui/button";
import { useSession } from "../session-context";
import UserButton from "./UserButton";

export default function AuthButton({ type }: { type: "header" | "button" }) {
  const { user } = useSession();
  if (user && type === "header") return <UserButton />;
  if (user) return <Button asChild><Link to="/dashboard" replace>Open chats</Link></Button>;

  return (
    <Button asChild className="brand-cta min-h-11 rounded-full px-5"
      variant={type === "header" ? "outline" : "default"}>
      <Link to="/login">{type === "header" ? "Sign in" : "Start Chatting Free"}</Link>
    </Button>
  );
}
