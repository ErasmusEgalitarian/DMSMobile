import React from "react";
import { Screen } from "@components/ui/Screen";
import { BleConnectCard } from "@features/ble/components/BleConnectCard";

export default function BleScreen() {
  return (
    <Screen appearance="dark">
      <BleConnectCard />
    </Screen>
  );
}
