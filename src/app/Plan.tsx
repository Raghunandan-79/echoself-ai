import { useState } from "react";
import { ChevronRight } from "lucide-react";
import type { Review } from "@/lib/pitch";
import type { Progress } from "@/lib/pitch-history";
import s from "./pitch.module.css";

export function Plan({
  review,
  items,
  change,
}: {
  review: Review;
  items: Progress[];
  change: (next: Progress[]) => void;
}) {
  const [closed, set] = useState<number[]>([]);
  function branch(i: number, title: string, count: number, total: number) {
    const open = !closed.includes(i);
    return (
      <div className={s.branch}>
        <button
          aria-expanded={open}
          aria-label={(open ? "Collapse " : "Expand ") + title}
          onClick={() =>
            set(open ? [...closed, i] : closed.filter((x) => x !== i))
          }
        >
          <ChevronRight />
        </button>
        <label>
          <input
            type="checkbox"
            checked={count === total}
            ref={(e) => {
              if (e) e.indeterminate = count > 0 && count < total;
            }}
            disabled
          />
          <span>{title}</span>
        </label>
        <small>
          {count}/{total}
        </small>
      </div>
    );
  }
  const flags = items.map((p) => [p.work ?? p.done, p.proof ?? p.done]);
  const firstGap=flags.flat().findIndex(v=>!v);
  const cursor=firstGap<0?items.length*2:firstGap;
  return (
    <div className={s.tree}>
    <p className={s.guide}>{cursor===items.length*2?"All steps complete": "Step "+(cursor+1)+" of "+items.length*2+" · "+(cursor%2?"Confirm the evidence":"Complete the action")}</p>
      {branch(
        -1,
        "All improvements",
        flags.flat().filter(Boolean).length,
        items.length * 2,
      )}
      {!closed.includes(-1) &&
        items.map((item, i) => (
          <div className={s.node} key={i} data-locked={2*i>cursor}>
            {branch(
              i,
              review.actions[i].task,
              flags[i].filter(Boolean).length,
              2,
            )}
            {!closed.includes(i) && (
              <div className={s.leaves}>
                {["Complete the action", review.actions[i].evidence].map(
                  (text, k) => (
                    <label key={k}>
                      <input
                        type="checkbox"
                        checked={flags[i][k]}
                        disabled={2*i+k>cursor || 2*i+k<cursor-1}
                        onChange={(e) => {
                          const [work, proof] = flags[i].map((b, n) =>
                            k === n ? e.target.checked : b,
                          );
                          change(
                            items.map((p, j) =>
                              i === j
                                ? { ...p, work, proof, done: work && proof }
                                : p,
                            ),
                          );
                        }}
                      />
                      <span>{text}</span>
                    </label>
                  ),
                )}
                <input
                  type="text"
                  value={item.note}
                  maxLength={500}
                  placeholder="Add a note or result"
                  aria-label={"Task " + (i + 1) + " notes"}
                  onChange={(e) =>
                    change(
                      items.map((p, j) =>
                        i === j ? { ...p, note: e.target.value } : p,
                      ),
                    )
                  }
                />
              </div>
            )}
          </div>
        ))}
    </div>
  );
}
