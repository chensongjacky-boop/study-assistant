import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { Header } from "@/components/Header";
import { NewTopicForm } from "@/components/NewTopicForm";

export const dynamic = "force-dynamic";

export default async function NewTopicPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return (
    <>
      <Header email={user.email} />
      <main className="mx-auto max-w-xl px-4 py-8">
        <NewTopicForm />
      </main>
    </>
  );
}
