import { describe, expect, mock, test } from "bun:test";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { Button } from "./Button";
import { Modal } from "./Modal";

type User = ReturnType<typeof userEvent.setup>;

const need = (ok: boolean, what: string) => {
  if (!ok) throw new Error(`not implemented: MC: ${what}`);
};

function Form({ dirty, busy = false, onClose }: { dirty: boolean; busy?: boolean; onClose: () => void }) {
  const [title, setTitle] = useState("Japanese N4 verbs");

  return (
    <Modal
      open
      title="Edit deck"
      description="Change the deck's title."
      dirty={dirty}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button>Save</Button>
        </>
      }
    >
      <label htmlFor="title">Title</label>
      <input id="title" value={title} onChange={(event) => setTitle(event.target.value)} />
    </Modal>
  );
}

const form = () => screen.queryByRole("dialog", { name: "Edit deck", hidden: true });

const prompt = () => screen.queryByRole("alertdialog", { name: "Discard changes?" });

const clickOutside = (user: User, dialog: HTMLElement) => user.click(dialog);

const pressInsideReleaseOutside = async (user: User, inside: HTMLElement, dialog: HTMLElement) => {
  await user.pointer([
    { keys: "[MouseLeft>]", target: inside },
    { pointerName: "mouse", target: dialog },
    { keys: "[/MouseLeft]", target: dialog },
  ]);
};

const openPrompt = async (user: User) => {
  const dialog = form()!;

  await user.clear(within(dialog).getByLabelText("Title"));
  await user.type(within(dialog).getByLabelText("Title"), "Japanese N3 verbs");
  await clickOutside(user, dialog);

  const opened = prompt();
  need(opened !== null, "a dirty form opens no Discard changes? prompt on an outside click");

  return opened!;
};

describe("a modal closes on a click outside it", () => {
  test("a click on the dimmed area outside closes it, like the close button", async () => {
    const user = userEvent.setup();
    const onClose = mock(() => {});
    render(<Form dirty={false} onClose={onClose} />);

    await clickOutside(user, form()!);

    need(onClose.mock.calls.length > 0, "a click outside the modal does not close it");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test("a click on the title, the body, the footer or the space between fields never closes it", async () => {
    const user = userEvent.setup();
    const onClose = mock(() => {});
    render(<Form dirty={false} onClose={onClose} />);

    const dialog = form()!;
    const panel = dialog.querySelector(".modal") as HTMLElement;

    await user.click(within(dialog).getByRole("heading", { name: "Edit deck" }));
    await user.click(panel.querySelector(".modal-head") as HTMLElement);
    await user.click(panel.querySelector(".modal-body") as HTMLElement);
    await user.click(panel.querySelector(".modal-foot") as HTMLElement);
    await user.click(panel);

    expect(onClose).not.toHaveBeenCalled();
    expect(form()).not.toBeNull();
  });

  test("a press that starts in a field and is released outside the modal does not close it", async () => {
    const user = userEvent.setup();
    const onClose = mock(() => {});
    render(<Form dirty={false} onClose={onClose} />);

    const dialog = form()!;

    await clickOutside(user, dialog);
    need(onClose.mock.calls.length > 0, "a click outside the modal does not close it");

    await pressInsideReleaseOutside(user, within(dialog).getByLabelText("Title"), dialog);

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test("while it is saving, neither a click outside, the close button nor Escape closes it", async () => {
    const user = userEvent.setup();
    const onClose = mock(() => {});
    render(<Form dirty={false} busy onClose={onClose} />);

    const dialog = form()!;

    await clickOutside(user, dialog);
    await user.click(within(dialog).getByRole("button", { name: "Close" }));
    await user.keyboard("{Escape}");

    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("a form with unsaved changes asks before it closes", () => {
  test("a click outside, the close button and Escape each ask Discard changes? and leave the form open", async () => {
    const user = userEvent.setup();
    const onClose = mock(() => {});
    render(<Form dirty onClose={onClose} />);

    await clickOutside(user, form()!);
    need(prompt() !== null, "an outside click on a dirty form opens no Discard changes? prompt");
    await user.click(within(prompt()!).getByRole("button", { name: "Keep editing" }));

    await user.click(within(form()!).getByRole("button", { name: "Close" }));
    need(prompt() !== null, "the close button on a dirty form opens no Discard changes? prompt");
    await user.click(within(prompt()!).getByRole("button", { name: "Keep editing" }));

    within(form()!).getByLabelText("Title").focus();
    await user.keyboard("{Escape}");
    need(prompt() !== null, "Escape on a dirty form opens no Discard changes? prompt");

    expect(onClose).not.toHaveBeenCalled();
    expect(form()).not.toBeNull();
  });

  test("the prompt says what is lost and focuses Keep editing", async () => {
    const user = userEvent.setup();
    render(<Form dirty onClose={() => {}} />);

    await clickOutside(user, form()!);
    need(prompt() !== null, "an outside click on a dirty form opens no Discard changes? prompt");

    const opened = prompt()!;

    expect(within(opened).getByText("What you’ve entered here will be lost.")).toBeDefined();
    expect(within(opened).getByRole("button", { name: "Discard" }).classList.contains("btn-danger")).toBe(true);
    expect(document.activeElement).toBe(within(opened).getByRole("button", { name: "Keep editing" }));
  });

  test("Cancel closes a dirty form without asking", async () => {
    const user = userEvent.setup();
    const onClose = mock(() => {});
    render(<Form dirty onClose={onClose} />);

    await user.click(within(form()!).getByRole("button", { name: "Cancel" }));

    expect(prompt()).toBeNull();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test("a form with no changes closes at once", async () => {
    const user = userEvent.setup();
    const onClose = mock(() => {});
    render(<Form dirty={false} onClose={onClose} />);

    await clickOutside(user, form()!);

    need(onClose.mock.calls.length > 0, "a click outside the modal does not close it");
    expect(prompt()).toBeNull();
  });
});

describe("the Discard changes? prompt", () => {
  test("Keep editing returns to the form with the typed value intact", async () => {
    const user = userEvent.setup();
    const onClose = mock(() => {});
    render(<Form dirty onClose={onClose} />);

    const opened = await openPrompt(user);
    await user.click(within(opened).getByRole("button", { name: "Keep editing" }));

    expect(prompt()).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect((within(form()!).getByLabelText("Title") as HTMLInputElement).value).toBe("Japanese N3 verbs");
  });

  test("the prompt's close button returns to the form", async () => {
    const user = userEvent.setup();
    const onClose = mock(() => {});
    render(<Form dirty onClose={onClose} />);

    const opened = await openPrompt(user);
    await user.click(within(opened).getByRole("button", { name: "Close" }));

    expect(prompt()).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect((within(form()!).getByLabelText("Title") as HTMLInputElement).value).toBe("Japanese N3 verbs");
  });

  test("Escape in the prompt returns to the form", async () => {
    const user = userEvent.setup();
    const onClose = mock(() => {});
    render(<Form dirty onClose={onClose} />);

    await openPrompt(user);
    await user.keyboard("{Escape}");

    expect(prompt()).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect((within(form()!).getByLabelText("Title") as HTMLInputElement).value).toBe("Japanese N3 verbs");
  });

  test("a click outside the prompt returns to the form", async () => {
    const user = userEvent.setup();
    const onClose = mock(() => {});
    render(<Form dirty onClose={onClose} />);

    const opened = await openPrompt(user);
    const promptDialog = opened.tagName === "DIALOG" ? opened : (opened.closest("dialog") as HTMLElement);
    await clickOutside(user, promptDialog);

    expect(prompt()).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect((within(form()!).getByLabelText("Title") as HTMLInputElement).value).toBe("Japanese N3 verbs");
  });

  test("Discard closes the form", async () => {
    const user = userEvent.setup();
    const onClose = mock(() => {});
    render(<Form dirty onClose={onClose} />);

    const opened = await openPrompt(user);
    await user.click(within(opened).getByRole("button", { name: "Discard" }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
