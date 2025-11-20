import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BleManager,
  Characteristic,
  Device,
  Subscription
} from "react-native-ble-plx";
import { PermissionsAndroid, Platform } from "react-native";
import { Buffer } from "buffer";
import { useToast } from "@components/ui/ToastProvider";
import { useAuth } from "@features/auth/hooks/useAuth";

const SERVICE_UUID = "FFF0";
const WRITE_CHARACTERISTIC_UUID = "FFF1";
const NOTIFY_CHARACTERISTIC_UUID = "FFF2";

type ConnectionStatus = "idle" | "scanning" | "connecting" | "connected";

interface WeightNotification {
  status: string;
  weightGrams: number;
}

const base64Encode = (input: string) => Buffer.from(input, "utf-8").toString("base64");

export const useBleScale = () => {
  const toast = useToast();
  const { user } = useAuth();

  const managerRef = useRef(new BleManager());
  const monitorSubscriptionRef = useRef<Subscription | null>(null);

  const [devices, setDevices] = useState<Device[]>([]);
  const [connectedDevice, setConnectedDevice] = useState<Device | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>("idle");
  const [lastWeight, setLastWeight] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      monitorSubscriptionRef.current?.remove();
      managerRef.current.destroy();
    };
  }, []);

  const handleError = useCallback(
    (message: string) => {
      setErrorMessage(message);
      toast.show(message);
    },
    [toast]
  );

  const requestPermissions = useCallback(async (): Promise<boolean> => {
    if (Platform.OS === "android") {
      const apiLevel = Number(Platform.Version);
      if (apiLevel >= 31) {
        // Android 12+ exige permissões explícitas de scan/connect antes de qualquer operação BLE.
        const scanGranted = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
          {
            title: "Permissão de Bluetooth",
            message:
              "Precisamos do Bluetooth para encontrar a balança e registrar o peso.",
            buttonPositive: "Permitir"
          }
        );
        const connectGranted = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
          {
            title: "Conectar à balança",
            message: "Permita conectar para enviar os dados de usuário e material.",
            buttonPositive: "Permitir"
          }
        );

        return (
          scanGranted === PermissionsAndroid.RESULTS.GRANTED &&
          connectGranted === PermissionsAndroid.RESULTS.GRANTED
        );
      }

      const fineLocation = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
        {
          title: "Localização necessária",
          message:
            "Precisamos da localização para usar o Bluetooth Low Energy da balança.",
          buttonPositive: "Permitir"
        }
      );

      return fineLocation === PermissionsAndroid.RESULTS.GRANTED;
    }

    return true;
  }, []);

  const startScan = useCallback(async () => {
    setErrorMessage(null);
    const permissionGranted = await requestPermissions();

    if (!permissionGranted) {
      handleError("Permissão de Bluetooth é necessária para continuar.");
      return;
    }

    setStatus("scanning");
    setDevices([]);

    managerRef.current.startDeviceScan([SERVICE_UUID], null, (error, device) => {
      if (error) {
        const iOSMessage =
          Platform.OS === "ios"
            ? "Bluetooth bloqueado. Ative a permissão nos Ajustes para seguir."
            : "Falha ao buscar dispositivos. Tente novamente.";
        handleError(iOSMessage);
        setStatus("idle");
        managerRef.current.stopDeviceScan();
        return;
      }

      if (device) {
        setDevices((current) => {
          const alreadyListed = current.find((item) => item.id === device.id);
          if (alreadyListed) {
            return current;
          }
          return [...current, device];
        });
      }
    });

    setTimeout(() => {
      managerRef.current.stopDeviceScan();
      setStatus("idle");
    }, 10000);
  }, [handleError, requestPermissions]);

  const connectToDevice = useCallback(
    async (deviceId: string) => {
      try {
        setStatus("connecting");
        setErrorMessage(null);
        managerRef.current.stopDeviceScan();

        const device = await managerRef.current.connectToDevice(deviceId);
        await device.discoverAllServicesAndCharacteristics();
        setConnectedDevice(device);
        setStatus("connected");

        monitorSubscriptionRef.current?.remove();
        // Monitoramento contínuo da característica da balança para receber o peso em tempo real.
        monitorSubscriptionRef.current =
          device.monitorCharacteristicForService(
            SERVICE_UUID,
            NOTIFY_CHARACTERISTIC_UUID,
            (error, characteristic: Characteristic | null) => {
              if (error) {
                handleError("Erro ao escutar o peso da balança.");
                return;
              }

              if (characteristic?.value) {
                try {
                  const decoded = Buffer.from(
                    characteristic.value,
                    "base64"
                  ).toString("utf-8");
                  const parsed: WeightNotification = JSON.parse(decoded);
                  setLastWeight(parsed.weightGrams);
                } catch (parseError) {
                  console.warn("Erro ao converter peso recebido:", parseError);
                }
              }
            }
          );
      } catch (error) {
        console.warn("Erro na conexão BLE:", error);
        handleError("Não foi possível conectar à balança.");
        setStatus("idle");
      }
    },
    [handleError]
  );

  const disconnect = useCallback(async () => {
    if (connectedDevice) {
      monitorSubscriptionRef.current?.remove();
      monitorSubscriptionRef.current = null;
      try {
        await managerRef.current.cancelDeviceConnection(connectedDevice.id);
      } catch (error) {
        console.warn("Erro ao desconectar:", error);
      }
      setConnectedDevice(null);
      setStatus("idle");
    }
  }, [connectedDevice]);

  const sendWeighingData = useCallback(
    async (materialId: string) => {
      if (!connectedDevice) {
        handleError("Conecte em uma balança primeiro.");
        return;
      }

      try {
        const payload = {
          userId: user?.id ?? "user-123",
          materialId,
          cmd: "start"
        };
        const encoded = base64Encode(JSON.stringify(payload));

        // Escrita na característica da balança dispara a pesagem.
        await managerRef.current.writeCharacteristicWithResponseForDevice(
          connectedDevice.id,
          SERVICE_UUID,
          WRITE_CHARACTERISTIC_UUID,
          encoded
        );
        toast.show("Solicitação enviada para a balança.");
      } catch (error) {
        console.warn("Falha ao enviar dados para a balança:", error);
        handleError("Não foi possível enviar os dados. Tente novamente.");
      }
    },
    [connectedDevice, handleError, toast, user?.id]
  );

  const state = useMemo(
    () => ({
      devices,
      connectedDevice,
      status,
      lastWeight,
      errorMessage
    }),
    [devices, connectedDevice, status, lastWeight, errorMessage]
  );

  return {
    ...state,
    startScan,
    connectToDevice,
    disconnect,
    sendWeighingData
  };
};
