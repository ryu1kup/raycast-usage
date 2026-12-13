import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { usageUrls } from "./presentation";
import { localTime, percent } from "./quota";
import { useUsage } from "./use-usage";

export default function Usage() {
  const { cards, isLoading, refresh } = useUsage();
  return (
    <List isLoading={isLoading} searchBarPlaceholder="サービス名、利用枠で検索">
      {cards.map((card) => {
        const actions = (
          <ActionPanel>
            <Action title="今すぐ更新" icon={Icon.ArrowClockwise} onAction={refresh}
              shortcut={{ modifiers: ["cmd"], key: "r" }} />
            <Action.OpenInBrowser title="公式の使用状況を開く" url={usageUrls[card.provider]} />
          </ActionPanel>
        );
        return (
          <List.Section
            key={card.provider}
            title={card.provider}
            subtitle={card.updated + (card.stale ? "（古いデータ）" : "")}
          >
            {card.fraction === undefined && (
              <List.Item
                title={card.value}
                subtitle={card.provider === "Claude" ? "Claude Code のログインと /usage を確認" : "Codex のログインと /status を確認"}
                icon={Icon.QuestionMarkCircle}
                actions={actions}
              />
            )}
            {card.windows.map((w, i) => {
              const limited = w.used >= 100;
              const color = limited ? Color.Red : w.used >= 90 ? Color.Orange : Color.Green;
              return (
                <List.Item
                  key={i}
                  keywords={[card.provider]}
                  icon={{ source: limited ? Icon.Lock : Icon.CheckCircle, tintColor: color }}
                  title={w.label}
                  subtitle={limited ? "制限中" : "利用可能"}
                  accessories={[
                    { text: w.reset ? localTime(w.reset) + (limited ? " 解除予定" : " リセット") : "時刻不明" },
                    { tag: { value: "残り " + percent(100 - w.used), color } },
                  ]}
                  actions={actions}
                />
              );
            })}
          </List.Section>
        );
      })}
    </List>
  );
}
