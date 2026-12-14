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
            title="Show Usage Breakdown"
            icon={Icon.List}
            onAction={() => launchCommand({ name: "usage", type: LaunchType.UserInitiated })}
          />
          <Action title="Refresh Now" icon={Icon.ArrowClockwise} onAction={refresh} />
          <Action.OpenInBrowser title="Open Claude Usage" url={usageUrls.Claude} />
          <Action.OpenInBrowser title="Open Codex Usage" url={usageUrls.Codex} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState title="Usage Unavailable" subtitle="Choose Refresh Now in Actions to try again." />
      {cards.map((card) => (
        <Widget.Gauges.Item
          key={card.provider}
          icon={icons[card.provider]}
          title={card.title}
          value={card.value}
          subtitle={card.subtitle}
          fraction={card.fraction}
          color={tint(card.tone)}
          isStale={card.stale}
          tooltip={card.tooltip}
        />
      ))}
    </Widget.Gauges>
  );
}
