"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { LiaCrownSolid, LiaTrophySolid, LiaCogSolid } from "react-icons/lia";
import { useLanguage } from "@/components/LanguageProvider";

type Leader = { username: string; elo: number; league: string; rank: number; is_premium: boolean };

export default function LeadersPanel() {
  const { t } = useLanguage();
  const { account } = useAuth();
  const [leaders, setLeaders] = useState<Leader[]>([]);
  const [message, setMessage] = useState("");
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    void fetch(`/api/leaderboard${account ? `?userId=${account.id}` : ""}`, { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json() as { leaderboard?: Leader[]; userRank?: { rank: number; elo: number; league: string } | null; error?: string };
        if (!response.ok) throw new Error(t(data.error ?? "Ошибка загрузки лидеров."));
        setLeaders(data.leaderboard ?? []);
        setMessage(data.userRank ? `${t("Ваше место")}: #${data.userRank.rank} · ${data.userRank.elo} Elo · ${data.userRank.league}` : "");
      })
      .catch((error: unknown) => setMessage(t(error instanceof Error ? error.message : "Ошибка загрузки лидеров.")));
  }, [account, refresh, t]);

  return (
    <section className="tab-content active">
      <div className="leaderboard-panel">
          <h2><LiaTrophySolid aria-hidden="true" /> {t("Таблица Лидеров")}</h2>
          <div className="leaderboard-user-rank">{t(message)}</div>
        <ol className="leaderboard-list">
          {leaders.map((player, index) => (
            <li className={`leaderboard-item${index < 3 ? " top3" : ""}`} key={`${player.username}-${index}`}>
              <span className="leaderboard-rank">{player.rank}</span>
              <span className="leaderboard-name">{player.username}{player.is_premium && <span className="vip-badge leaderboard-vip"><LiaCrownSolid aria-hidden="true" /> VIP</span>}</span>
              <span className="leaderboard-league">{player.league}</span>
              <span className="leaderboard-elo">{player.elo}</span>
            </li>
          ))}
          {!leaders.length && <li className="leaderboard-loading">{t(message || "Загрузка лидеров...")}</li>}
        </ol>
        <button onClick={() => { setMessage(""); setLeaders([]); setRefresh((count) => count + 1); }} className="refresh-btn" aria-label={t("Обновить лидеров")}><LiaCogSolid aria-hidden="true" /> {t("Обновить")}</button>
      </div>
    </section>
  );
}
