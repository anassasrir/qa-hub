import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within, testConfig } from "../test/render";
import Sidebar from "./Sidebar";
import React from "react";
import { usePathname, useSearchParams } from "next/navigation";

vi.mock("next/navigation", () => ({
  usePathname: vi.fn(() => ""),
  useSearchParams: vi.fn(() => new URLSearchParams("")),
}));

const withSearch = (query: string) =>
  vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams(query) as unknown as ReturnType<typeof useSearchParams>);
const runsButton = () => screen.getByRole("button", { name: "Runs & historique" });

beforeEach(() => {
  vi.mocked(usePathname).mockReturnValue("");
  withSearch("");
});

describe("Sidebar", () => {
  it("affiche la marque et les liens principaux, sans page Accueil", () => {
    render(<Sidebar />);
    expect(screen.getByText("QA Engineering Hub").closest("a")).toHaveAttribute("href", "/dashboard");
    expect(screen.queryByText("Accueil")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Tableau de bord" })).toHaveAttribute("href", "/dashboard");
    expect(screen.getByRole("link", { name: "Bugs" })).toBeInTheDocument();
  });

  it("n'ajoute pas ?project=all aux liens", () => {
    withSearch("project=all");
    render(<Sidebar />);
    expect(screen.getByText("QA Engineering Hub").closest("a")).toHaveAttribute("href", "/dashboard");
    expect(screen.getByRole("link", { name: "Tableau de bord" })).toHaveAttribute("href", "/dashboard");
  });

  it("met en évidence la page active", () => {
    vi.mocked(usePathname).mockReturnValue("/dashboard");
    render(<Sidebar />);
    const link = screen.getByRole("link", { name: "Tableau de bord" });
    expect(link).toHaveClass("bg-(--qa-primary)");
    expect(link).toHaveAttribute("aria-current", "page");
  });

  it("garde le projet sélectionné dans les liens", () => {
    withSearch("project=demo-ecommerce");
    render(<Sidebar />);
    expect(screen.getByText("QA Engineering Hub").closest("a")).toHaveAttribute("href", "/dashboard?project=demo-ecommerce");
    expect(screen.getByRole("link", { name: "Tableau de bord" })).toHaveAttribute("href", "/dashboard?project=demo-ecommerce");
  });

  it("ouvre et ferme le menu mobile", () => {
    render(<Sidebar />);
    const toggle = screen.getByTestId("mobile-toggle");
    expect(screen.getAllByText("Tableau de bord")).toHaveLength(1);
    fireEvent.click(toggle);
    expect(screen.getAllByText("Tableau de bord")).toHaveLength(2);
    // Les pages du groupe y sont listées directement.
    expect(screen.getByRole("link", { name: "Historique" })).toBeInTheDocument();
    fireEvent.click(toggle);
    expect(screen.getAllByText("Tableau de bord")).toHaveLength(1);
  });
});

describe("menu Runs & historique", () => {
  it("regroupe l'historique, la comparaison et le dernier run derrière un seul bouton", () => {
    withSearch("project=demo-ecommerce");
    render(<Sidebar />);
    expect(runsButton()).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("link", { name: /Historique/ })).not.toBeInTheDocument();

    fireEvent.click(runsButton());
    expect(runsButton()).toHaveAttribute("aria-expanded", "true");
    const menu = screen.getByRole("list");
    const links = within(menu).getAllByRole("link");
    expect(links.map((l) => l.getAttribute("href"))).toEqual([
      "/history?project=demo-ecommerce",
      "/compare?project=demo-ecommerce",
      "/details?project=demo-ecommerce",
    ]);
    expect(within(menu).getByText("Régressions et corrections entre deux runs")).toBeInTheDocument();
  });

  it("se ferme en choisissant une page, avec Échap ou par un clic à l'extérieur", () => {
    render(<Sidebar />);
    fireEvent.click(runsButton());
    fireEvent.click(screen.getByRole("link", { name: /Comparaison des runs/ }));
    expect(runsButton()).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(runsButton());
    fireEvent.keyDown(document, { key: "Escape" });
    expect(runsButton()).toHaveAttribute("aria-expanded", "false");
    expect(runsButton()).toHaveFocus();

    fireEvent.click(runsButton());
    fireEvent.mouseDown(document.body);
    expect(runsButton()).toHaveAttribute("aria-expanded", "false");
  });

  it("est actif sur une de ses pages, qui est marquée comme courante", () => {
    vi.mocked(usePathname).mockReturnValue("/compare");
    render(<Sidebar />);
    expect(runsButton()).toHaveClass("bg-(--qa-primary)");
    fireEvent.click(runsButton());
    expect(screen.getByRole("link", { name: /Comparaison des runs/ })).toHaveAttribute("aria-current", "page");
  });

  it("devient un lien simple quand une seule de ses pages est activée", () => {
    const config = { ...testConfig, features: { ...testConfig.features, compare: false, details: false } };
    render(<Sidebar />, { config });
    expect(screen.queryByRole("button", { name: "Runs & historique" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Historique" })).toHaveAttribute("href", "/history");
  });
});
