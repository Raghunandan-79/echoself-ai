import AvatarTab from "@/components/AvatarTab";

export const metadata = { title: "EchoSelf · Video call" };

export default async function CallPage({
  searchParams,
}: {
  searchParams: Promise<{ avatar?: string }>;
}) {
  const { avatar } = await searchParams;
  return <AvatarTab callOnly initialAvatarId={avatar} localClones={[]} dgxClones={[]} dgxPresets={[]} />;
}
