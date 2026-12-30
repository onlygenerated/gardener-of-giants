type Preview = { number: number; sha: string };

export function changedPreviews(
  previews: Preview[], base: string, built: (number: number) => boolean,
  get?: (url: string) => Promise<{ ok: boolean; text(): Promise<string> }>,
): Promise<Preview[]>;

export function announce(options: {
  github: unknown; repo: { owner: string; repo: string }; changed: Preview[]; base: string;
}): Promise<void>;
