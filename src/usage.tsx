import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { remainingLabel, resetLabel, usageHelp, usageUrls } from "./presentation";
import { useUsage } from "./use-usage";

export default function Usage() {
  const { cards, isLoading, refresh } = useUsage();
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search by service or quota window...">
      {cards.map((card) => {
        const actions = (
          <ActionPanel>
            <Action title="Refresh Now" icon={Icon.ArrowClockwise} onAction={refresh}
              shortcut={{ modifiers: ["cmd"], key: "r" }} />
            <Action.OpenInBrowser title={`Open ${card.provider} Usage`} url={usageUrls[card.provider]} />
          </ActionPanel>
        );
        return (
          <List.Section
            key={card.provider}
            title={card.provider}
            subtitle={card.updated + (card.stale ? " (stale)" : "")}
          >
            {card.fraction === undefined && card.value !== card.balance && (
              <List.Item
                title={card.value}
                subtitle={usageHelp[card.provider]}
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
                  subtitle={limited ? "At limit" : "Available"}
                  accessories={[
                    { text: resetLabel(w) },
                    { tag: { value: remainingLabel(100 - w.used), color } },
                  ]}
                  actions={actions}
                />
              );
            })}
            {card.balance !== undefined && (
              <List.Item
                keywords={[card.provider]}
                icon={Icon.Wallet}
                title="Prepaid balance"
                accessories={[{ text: card.balance }]}
                actions={actions}
              />
            )}
          </List.Section>
        );
      })}
    </List>
  );
}
