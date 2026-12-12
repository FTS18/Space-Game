import React from "react";
import { notFound } from "next/navigation";
import { gamesMap } from "../../../lib/games";
import GameCabinetClient from "../../../components/games/GameCabinetClient";

interface GamePageProps {
  params: Promise<{
    slug: string;
  }>;
}

export default async function GamePage({ params }: GamePageProps): Promise<React.JSX.Element> {
  const { slug } = await params;
  if (!gamesMap[slug]) {
    notFound();
  }
  return <GameCabinetClient slug={slug} />;
}
