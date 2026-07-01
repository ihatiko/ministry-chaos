import { useCallback, useEffect, useRef, useState } from "react";
import { randomPhrase } from "./ministry-phrases.js";
import "./assistant.css";

interface MinistryAssistantProps {
  /** id своего министерства — фразы подбираются под него. */
  ministryId: string | null | undefined;
}

const SHOW_MS = 7000; // сколько висит реплика
const MIN_GAP = 45_000; // минимум между появлениями
const RAND_GAP = 30_000; // + случайность (итого ~45–75с, «раз в минуту»)
const FIRST_MS = 14_000; // первое появление вскоре после входа

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
}

/** Помощник министра: раз в ~минуту выскакивает в правом нижнем углу с облачком
 *  и бросает случайную реплику в тему ведомства. Кликом — прячется досрочно. */
export function MinistryAssistant({ ministryId }: MinistryAssistantProps) {
  const [visible, setVisible] = useState(false);
  const [phrase, setPhrase] = useState("");
  const timers = useRef<number[]>([]);

  const clearTimers = () => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
  };

  const scheduleNext = useCallback(
    (delay: number) => {
      const showAt = window.setTimeout(() => {
        setPhrase(randomPhrase(ministryId));
        setVisible(true);
        const hideAt = window.setTimeout(() => {
          setVisible(false);
          scheduleNext(MIN_GAP + Math.random() * RAND_GAP);
        }, SHOW_MS);
        timers.current.push(hideAt);
      }, delay);
      timers.current.push(showAt);
    },
    [ministryId],
  );

  useEffect(() => {
    clearTimers();
    scheduleNext(FIRST_MS);
    return clearTimers;
  }, [scheduleNext]);

  function dismiss() {
    clearTimers();
    setVisible(false);
    scheduleNext(MIN_GAP + Math.random() * RAND_GAP);
  }

  const reduced = prefersReducedMotion();

  return (
    <div
      className={
        "asst" +
        (visible ? " asst--in" : "") +
        (reduced ? " asst--reduced" : "")
      }
      aria-hidden={!visible}
    >
      <button
        type="button"
        className="asst__inner"
        onClick={dismiss}
        tabIndex={visible ? 0 : -1}
        aria-label="Помощник министра"
      >
        <div className="asst__bubble">
          {phrase}
          <span className="asst__tail" aria-hidden="true" />
        </div>
        <svg
          className="asst__char"
          viewBox="0 0 64 72"
          width="64"
          height="72"
          aria-hidden="true"
        >
          {/* тень */}
          <ellipse cx="32" cy="69" rx="16" ry="3" fill="rgba(0,0,0,0.25)" />
          {/* пиджак */}
          <path
            d="M14 68 Q14 46 32 44 Q50 46 50 68 Z"
            fill="#3a4a5a"
            stroke="#26323d"
            strokeWidth="1.5"
          />
          {/* рубашка + галстук */}
          <path d="M28 46 L32 44 L36 46 L34 62 L30 62 Z" fill="#f3ede0" />
          <path d="M31 47 L33 47 L34 60 L32 63 L30 60 Z" fill="#b5392b" />
          {/* шея */}
          <rect x="29" y="38" width="6" height="8" fill="#e6b98f" />
          {/* голова */}
          <circle cx="32" cy="30" r="14" fill="#f0c398" stroke="#c99b6b" strokeWidth="1.2" />
          {/* волосы */}
          <path d="M18 27 Q20 15 32 15 Q44 15 46 27 Q40 20 32 20 Q24 20 18 27 Z" fill="#3a2f27" />
          {/* глаза */}
          <circle cx="27" cy="30" r="1.8" fill="#241f17" />
          <circle cx="37" cy="30" r="1.8" fill="#241f17" />
          {/* улыбка */}
          <path d="M27 35 Q32 39 37 35" stroke="#8a5a3a" strokeWidth="1.6" fill="none" strokeLinecap="round" />
        </svg>
      </button>
    </div>
  );
}
