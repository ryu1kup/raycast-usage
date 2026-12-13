import { Action, ActionPanel, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { usageUrls } from "../presentation";
import { serviceIcon } from "../service-icon";
import { tint, useUsage } from "../use-usage";

const icons = {
  Claude: serviceIcon("Claude") ?? Icon.Stars,
  Codex: serviceIcon("Codex") ?? Icon.Terminal,
};

export default function Limits() {
  const { cards, isLoading, refresh } = useUsage();
  return (
    <Widget.Gauges
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action
            title="利用枠の内訳を表示"
            icon={Icon.List}
            onAction={() => launchCommand({ name: "usage", type: LaunchType.UserInitiated })}
          />
          <Action title="今すぐ更新" icon={Icon.ArrowClockwise} onAction={refresh} />
          <Action.OpenInBrowser title="Claude の使用状況を開く" url={usageUrls.Claude} />
          <Action.OpenInBrowser title="Codex の使用状況を開く" url={usageUrls.Codex} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState title="使用状況を取得できません" subtitle="アクションから再度更新してください" />
      {cards.map((card) => (
        <Widget.Gauges.Item
          key={card.provider}
          icon={icons[card.provider]}
          title={card.title}
          value={card.fraction === 0 ? "制限中" : card.value}
          subtitle={card.fraction === 0 ? card.value : card.provider}
          fraction={card.fraction}
          color={tint(card.tone)}
          isStale={card.stale}
          tooltip={card.tooltip}
        />
      ))}
    </Widget.Gauges>
  );
}
