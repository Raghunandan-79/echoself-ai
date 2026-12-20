import Link from "next/link";
import { ArrowUpRight, BookOpen, MessageCircle, Video } from "lucide-react";
import { presets, portraitUrl } from "@/lib/avatar-presets";
import ui from "./Studio.module.css";

export default function CompanionPicker({ onChat }: { onChat: (id: string) => void }) {
  return (
    <section className={ui.picker} aria-labelledby="companion-heading">
      <h1 id="companion-heading">What would you like to work through?</h1>
      <p>Choose a specialist guide or start a conversation with a listening companion.</p>
      <Link href="/mentor" className={ui.mentorLink}>
        <BookOpen aria-hidden="true" />
        <span><strong>Student guidance</strong><small>Project mentor, study planning, academics, careers and well-being</small></span>
        <ArrowUpRight aria-hidden="true" />
      </Link>
      <div className={ui.pair}>
        {presets.map(person => (
          <article key={person.id} className={ui.portrait}>
            <img src={portraitUrl(person)} alt="" width={1254} height={1254} fetchPriority="high" />
            <div className={ui.details}>
              <h2>{person.name}</h2>
              <p>{person.id === "preset_meera"
                ? "A gentle listener who helps you put feelings into words."
                : "A calm listener who helps you untangle what happened."}</p>
              <div className={ui.actions}>
                <Link href={`/call?avatar=${person.id}`} aria-label={`Video call with ${person.name}`}>
                  <Video size={18} /> Talk
                </Link>
                <button onClick={() => onChat(person.id)} aria-label={`Chat with ${person.name}`}>
                  <MessageCircle size={17} /> Chat
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
