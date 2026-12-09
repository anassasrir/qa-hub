import { describe, expect, it, vi, afterEach } from "vitest";
import { THEME_IDS, THEMES, resolveTheme } from "@anassasrir/qa-hub-core/themes";
import { fireEvent, render, screen, within } from "../../test/render";
import DesignClient from "./DesignClient";
import { SAMPLE_HISTORY } from "./samples";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/design",
}));

const themes = THEME_IDS.map((id) => THEMES[id]);

describe("DesignClient", () => {
  afterEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute("data-qa-theme");
  });

  it("applique le thème de l'instance, surcharges comprises", () => {
    render(<DesignClient instanceTheme={resolveTheme("classic", { primary: "#123456" })} themes={themes} />);
    const preview = screen.getByTestId("design-preview");
    expect(preview).toHaveAttribute("data-theme", "classic");
    expect(preview.style.getPropertyValue("--qa-primary")).toBe("#123456");
    expect(preview.style.getPropertyValue("--qa-passed")).toBe("#76b09a");
  });

  it("change de thème et recalcule les variables", () => {
    render(<DesignClient instanceTheme={THEMES.classic} themes={themes} />);
    fireEvent.click(screen.getByRole("radio", { name: "Sombre" }));
    const preview = screen.getByTestId("design-preview");
    expect(preview).toHaveAttribute("data-theme", "dark");
    expect(preview.style.getPropertyValue("--color-white")).toBe(THEMES.dark.surface);
    expect(screen.getByRole("radio", { name: "Sombre" })).toHaveAttribute("aria-checked", "true");
  });

  it("mémorise le thème choisi pour toutes les pages, puis revient au thème de l'instance", () => {
    const { unmount } = render(<DesignClient instanceTheme={THEMES.classic} themes={themes} />);
    fireEvent.click(screen.getByRole("radio", { name: "Sombre" }));
    expect(document.documentElement.getAttribute("data-qa-theme")).toBe("dark");
    unmount();
    // En quittant /design, le choix reste appliqué ; en y revenant, il est présélectionné.
    expect(document.documentElement.getAttribute("data-qa-theme")).toBe("dark");
    render(<DesignClient instanceTheme={THEMES.classic} themes={themes} />);
    expect(screen.getByRole("radio", { name: "Sombre" })).toHaveAttribute("aria-checked", "true");

    fireEvent.click(screen.getByRole("radio", { name: /^Instance/ }));
    expect(document.documentElement.hasAttribute("data-qa-theme")).toBe(false);
    expect(localStorage.getItem("qa-hub-theme")).toBeNull();
  });

  it("présente les couleurs, les composants et les graphiques", () => {
    render(<DesignClient instanceTheme={THEMES.classic} themes={themes} />);
    for (const title of ["Couleurs de marque et de statut", "Neutres et surfaces", "Typographie", "Composants et états"]) {
      expect(screen.getByRole("heading", { name: title })).toBeInTheDocument();
    }
    const badges = screen.getByRole("heading", { name: "Badges de statut" }).closest(".rounded-2xl") as HTMLElement;
    expect(within(badges).getAllByText("Instable")).toHaveLength(2);
    for (const title of ["En-tête de page", "Barre de filtres", "Boutons", "État vide", "En-tête de carte"]) {
      expect(screen.getByRole("heading", { name: title })).toBeInTheDocument();
    }
    expect(screen.getAllByText(/AA/).length).toBeGreaterThan(10);
    expect(screen.queryByText("✗")).not.toBeInTheDocument();
  });

  it("des exemples couvrent tous les statuts", () => {
    const statuses = new Set(SAMPLE_HISTORY[0].tests.map((t) => t.status));
    expect(statuses).toEqual(new Set(["passed", "unexpected", "flaky", "skipped"]));
  });
});
