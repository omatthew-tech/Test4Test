import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import { Button, LoadingIndicator, Stack } from "@test4test/design-system";

const meta = {
  title: "Components/Loading indicator",
  component: LoadingIndicator,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof LoadingIndicator>;

export default meta;
type Story = StoryObj<typeof meta>;

function LoadingExample() {
  const [paused, setPaused] = useState(true);
  return (
    <Stack>
      <LoadingIndicator
        key={String(paused)}
        paused={paused}
        label="Loading your submissions"
        description="Pulling together your submitted tests and their latest ratings."
      />
      <Button variant="secondary" onClick={() => setPaused((value) => !value)}>
        {paused ? "Resume animation" : "Pause animation"}
      </Button>
      <LoadingIndicator
        paused
        label="Loading feedback for a test with a longer product name that wraps on narrow screens"
      />
      <LoadingIndicator variant="page" paused />
    </Stack>
  );
}

// @test4test-coverage loading-indicator | sizes: page, section | variants: page, section | states: loading, paused, reduced-motion, long-content
export const LoadingIndicatorContract: Story = {
  render: () => <LoadingExample />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("status", { name: "Loading your submissions" })).toBeVisible();
    const pageStatus = canvas.getByRole("status", { name: "Loading page…" });
    await expect(pageStatus).toBeVisible();
    await expect(pageStatus).not.toHaveTextContent("Loading page…");
    await userEvent.click(canvas.getByRole("button", { name: "Resume animation" }));
    await expect(canvas.getByRole("button", { name: "Pause animation" })).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Pause animation" }));
    await expect(canvas.getByRole("button", { name: "Resume animation" })).toBeVisible();
  },
};

export const Page: Story = {
  args: { variant: "page" },
};

export const Section: Story = {
  args: { label: "Checking feedback access" },
};
