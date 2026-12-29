import { useMessages } from "../i18n";
import { Icon } from "./Icon";

interface Props {
  pinned: boolean;
  onPin: (on: boolean) => void;
}

/** Next to the title of a page. Not in the list, where it would move what is being clicked. */
export function PinButton({ pinned, onPin }: Props) {
  const text = useMessages();
  return (
    <button
      type="button"
      aria-pressed={pinned}
      onClick={() => onPin(!pinned)}
      className={`flex shrink-0 items-center gap-1.5 rounded-control border px-2.5 py-1.5 text-small ${
        pinned
          ? "border-on bg-on text-on-ink forced-color-adjust-none"
          : "border-edge hover:bg-hover"
      }`}
    >
      <Icon name="pin" className={`size-3.5 ${pinned ? "" : "fill-none stroke-current"}`} />
      {text.pin}
    </button>
  );
}
