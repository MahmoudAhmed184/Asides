import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type Ref,
} from "react";

import { cn } from "~/lib/utils";

type AvatarImageStatus = "idle" | "loaded" | "error";

interface AvatarImageState {
  src: string;
  status: AvatarImageStatus;
}

const AvatarStateContext = createContext<AvatarImageState | undefined>(
  undefined,
);
const AvatarDispatchContext = createContext<
  ((state: AvatarImageState | undefined) => void) | undefined
>(undefined);

function Avatar({ className, ...props }: ComponentProps<"span">) {
  const [imageState, setImageState] = useState<AvatarImageState | undefined>(
    undefined,
  );

  return (
    <AvatarDispatchContext.Provider value={setImageState}>
      <AvatarStateContext.Provider value={imageState}>
        <span
          className={cn(
            "relative flex size-10 shrink-0 overflow-hidden rounded-full",
            className,
          )}
          data-slot="avatar"
          {...props}
        />
      </AvatarStateContext.Provider>
    </AvatarDispatchContext.Provider>
  );
}

function AvatarImage({
  className,
  onError,
  onLoad,
  ref,
  src,
  ...props
}: ComponentProps<"img">) {
  const imageState = useContext(AvatarStateContext);
  const setImageState = useContext(AvatarDispatchContext);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const status: AvatarImageStatus =
    src === undefined || src === ""
      ? "error"
      : imageState?.src === src
        ? imageState.status
        : "idle";

  useEffect(() => {
    const img = imgRef.current;

    if (
      src !== undefined &&
      src !== "" &&
      img !== null &&
      img.complete &&
      img.naturalWidth > 0
    ) {
      setImageState?.({ src, status: "loaded" });
    }

    return () => {
      setImageState?.(undefined);
    };
  }, [setImageState, src]);

  if (src === undefined || src === "" || status === "error") {
    return null;
  }

  return (
    <img
      className={cn(
        "aspect-square size-full object-cover",
        status !== "loaded" && "absolute inset-0 opacity-0",
        className,
      )}
      data-slot="avatar-image"
      onError={(event) => {
        setImageState?.({ src, status: "error" });
        onError?.(event);
      }}
      onLoad={(event) => {
        setImageState?.({ src, status: "loaded" });
        onLoad?.(event);
      }}
      ref={composeImageRefs(imgRef, ref)}
      src={src}
      {...props}
    />
  );
}

function AvatarFallback({ className, ...props }: ComponentProps<"span">) {
  const imageState = useContext(AvatarStateContext);

  if (imageState?.status === "loaded") {
    return null;
  }

  return (
    <span
      className={cn(
        "flex size-full items-center justify-center rounded-full bg-secondary font-serif font-semibold text-primary",
        className,
      )}
      data-slot="avatar-fallback"
      {...props}
    />
  );
}

function composeImageRefs(
  internalRef: React.RefObject<HTMLImageElement | null>,
  externalRef: Ref<HTMLImageElement> | undefined,
): Ref<HTMLImageElement> {
  return (node) => {
    internalRef.current = node;

    if (externalRef === undefined || externalRef === null) {
      return;
    }

    if (typeof externalRef === "function") {
      externalRef(node);
      return;
    }

    (externalRef as { current: HTMLImageElement | null }).current = node;
  };
}

export { Avatar, AvatarFallback, AvatarImage };
