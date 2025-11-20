import React, { useMemo, useState } from "react";
import { FlatList, StyleSheet, Text, View } from "react-native";
import { Card } from "@components/ui/Card";
import { Button } from "@components/ui/Button";
import { TextInputField } from "@components/ui/TextInputField";
import { useToast } from "@components/ui/ToastProvider";
import { useBleScale } from "../hooks/useBleScale";
import { useCreateWeighing } from "@features/weighings/hooks/useCreateWeighing";
import { colors, spacing } from "@lib/theme";

export const BleConnectCard: React.FC = () => {
  const {
    devices,
    status,
    connectedDevice,
    lastWeight,
    errorMessage,
    startScan,
    connectToDevice,
    disconnect,
    sendWeighingData
  } = useBleScale();
  const toast = useToast();
  const { mutateAsync: saveWeighing, isPending: isSaving } = useCreateWeighing();
  const [materialId, setMaterialId] = useState("papel");

  const isScanning = status === "scanning";
  const isConnected = status === "connected" && connectedDevice;

  const sortedDevices = useMemo(
    () => devices.sort((a, b) => (a.name || "").localeCompare(b.name || "")),
    [devices]
  );

  return (
    <Card variant="glass">
      <View style={styles.header}>
        <Text style={styles.title}>Conectar balança</Text>
        <Text style={styles.subtitle}>
          Procure a balança e envie os dados para iniciar a pesagem.
        </Text>
      </View>

      {errorMessage ? (
        <Text style={styles.error}>{errorMessage}</Text>
      ) : null}

      <Button
        label={isScanning ? "Buscando..." : "Buscar balança"}
        onPress={startScan}
        loading={isScanning}
      />

      <FlatList
        data={sortedDevices}
        keyExtractor={(item) => item.id}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        renderItem={({ item }) => {
          const isCurrent = connectedDevice?.id === item.id;

          return (
            <View style={styles.deviceRow}>
              <View>
                <Text style={styles.deviceName}>{item.name || "Sem nome"}</Text>
                <Text style={styles.deviceId}>{item.id}</Text>
              </View>
              <View style={styles.deviceButtonWrapper}>
                <Button
                  label={isCurrent ? "Desconectar" : "Conectar"}
                  onPress={() =>
                    isCurrent ? disconnect() : connectToDevice(item.id)
                  }
                  loading={status === "connecting" && !isCurrent}
                />
              </View>
            </View>
          );
        }}
        ListEmptyComponent={
          <Text style={styles.emptyMessage}>
            Nenhum dispositivo encontrado ainda.
          </Text>
        }
        style={styles.list}
      />

      <TextInputField
        label="Material"
        value={materialId}
        appearance="dark"
        onChangeText={setMaterialId}
        placeholder="Ex.: papel"
      />

      <Button
        label="Enviar dados"
        onPress={() => sendWeighingData(materialId.trim())}
        disabled={!isConnected}
      />

      <View style={styles.weightBox}>
        <Text style={styles.weightLabel}>Peso recebido:</Text>
        <Text style={styles.weightValue}>
          {lastWeight ? `${lastWeight} g` : "Aguardando..."}
        </Text>
      </View>

      <Button
        label={isSaving ? "Salvando..." : "Salvar peso"}
        onPress={async () => {
          if (!lastWeight) {
            toast.show("Aguardando peso da balança antes de salvar.");
            return;
          }
          await saveWeighing({
            materialId: materialId.trim() || "material",
            weightGrams: lastWeight,
            deviceExternalId: connectedDevice?.id ?? null
          });
        }}
        disabled={!lastWeight}
        loading={isSaving}
      />
    </Card>
  );
};

const styles = StyleSheet.create({
  header: {
    marginBottom: spacing.md
  },
  title: {
    fontSize: 20,
    fontWeight: "700",
    color: colors.textPrimary
  },
  subtitle: {
    color: colors.textSecondary,
    marginTop: spacing.xs,
    fontSize: 14,
    lineHeight: 20
  },
  error: {
    color: colors.danger,
    marginBottom: spacing.xs
  },
  separator: {
    height: spacing.sm
  },
  deviceRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginVertical: spacing.xs
  },
  deviceName: {
    fontSize: 16,
    fontWeight: "600",
    color: colors.textPrimary
  },
  deviceId: {
    fontSize: 12,
    color: colors.textMuted
  },
  emptyMessage: {
    textAlign: "center",
    color: colors.textMuted,
    marginVertical: spacing.md
  },
  deviceButtonWrapper: {
    width: 140
  },
  list: {
    maxHeight: 200,
    marginVertical: spacing.md
  },
  weightBox: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    marginTop: spacing.md
  },
  weightLabel: {
    fontSize: 14,
    color: colors.textSecondary
  },
  weightValue: {
    fontSize: 24,
    fontWeight: "700",
    color: colors.neonBlue,
    marginTop: spacing.xs
  }
});
