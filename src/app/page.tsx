import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { Header } from "@/components/Header";
import { TopicList } from "@/components/TopicList";

export const dynamic = "force-dynamic";

export default async function Home() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return (
    <>
      <Header email={user.email} />
      <main className="mx-auto max-w-5xl px-4 py-8">
        <TopicList />
      </main>
    </>
  );
}
