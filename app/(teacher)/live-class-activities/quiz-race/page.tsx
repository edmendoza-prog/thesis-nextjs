"use client";

import React from "react";
import { useRouter } from "next/navigation";
import QuizRaceGame from "../QuizRaceGame";

export default function QuizRaceStandalonePage() {
  const router = useRouter();

  return (
    <QuizRaceGame
      onClose={() => {
        router.push("/live-class-activities");
      }}
    />
  );
}
