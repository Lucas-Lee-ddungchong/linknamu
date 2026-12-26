import LinkCard from "@/components/LinkCard";
import ProfileHeader from "@/components/ProfileHeader";
import ThemeToggle from "@/components/ThemeToggle";
import { profile } from "@/data/profile";

export default function Home() {
  return (
    <>
      <div className="flex justify-end px-5 pt-4">
        <ThemeToggle />
      </div>
      <main className="mx-auto max-w-lg px-5 pb-16 pt-6 sm:pt-10">
        <ProfileHeader name={profile.name} bio={profile.bio} photo={profile.photo} />
        <ul className="mt-8 grid gap-3">
          {profile.links.map((link) => (
            <li key={link.id}>
              <LinkCard link={link} />
            </li>
          ))}
        </ul>
      </main>
    </>
  );
}
