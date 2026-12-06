import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { Header } from "@/components/Header";
import { TopicWorkspace } from "@/components/workspace/TopicWorkspace";

export const dynamic = "force-dynamic";

export default async function TopicPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const { id } = await params;
  return (
    <>
      <Header email={user.email} />
      <TopicWorkspace topicId={id} />
    </>
  );
}
