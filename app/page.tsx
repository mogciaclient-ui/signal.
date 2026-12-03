"use client";
import { useRouter } from "next/navigation";
import Login from "./login-form";
export default function Home() { const router = useRouter(); return <Login onSuccess={async () => { router.push("/dashboard"); router.refresh(); }} />; }
