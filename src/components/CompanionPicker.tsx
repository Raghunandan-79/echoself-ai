import Link from "next/link";
import { MessageCircle, Video } from "lucide-react";
import { presets, portraitUrl } from "@/lib/avatar-presets";
import ui from "./Studio.module.css";

export default function CompanionPicker({ onChat }: { onChat: (id: string) => void }) {
  return (
    <section className={ui.picker} aria-labelledby="companion-heading">
      <h1 id="companion-heading">Choose a companion</h1>
      <p>Talk face to face or start a chat with an AI companion.</p>
      <div className={ui.pair}>
        {presets.map(person => (
          <article key={person.id} className={ui.portrait}>
            <img src={portraitUrl(person)} alt="" width={1254} height={1254} fetchPriority="high" />
            <div className={ui.details}>
              <h2>{person.name}</h2>
              <p>{person.id === "preset_meera" ? "A thoughtful listener for everyday conversations." : "An upbeat tutor for working through ideas."}</p>
              <div className={ui.actions}>
                <Link href={`/call?avatar=${person.id}`} aria-label={`Video call with ${person.name}`}>
                  <Video size={18} /> Video call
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
