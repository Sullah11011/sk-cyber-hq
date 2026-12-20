import { Platform } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";

export type Picked = { uri: string; base64: string };

/**
 * Take a photo or pick one (phone camera, gallery, or a file on the laptop), shrunk to at most 1600 px
 * and saved as JPEG, so it uploads quickly and stays under the server's size limit.
 */
export async function pickPhoto(from: "camera" | "library"): Promise<Picked | null> {
  if (from === "camera" && Platform.OS !== "web") {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) throw new Error("Camera permission is off. Turn it on in your phone's settings.");
  } else if (Platform.OS !== "web") {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) throw new Error("Photo permission is off. Turn it on in your phone's settings.");
  }
  const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 1, allowsEditing: false };
  const r = from === "camera" && Platform.OS !== "web" ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
  if (r.canceled || !r.assets?.length) return null;
  const a = r.assets[0];
  const ctx = ImageManipulator.manipulate(a.uri);
  if ((a.width || 0) > 1600 || (a.height || 0) > 1600) {
    ctx.resize((a.width || 0) >= (a.height || 0) ? { width: 1600 } : { height: 1600 });
  }
  const img = await ctx.renderAsync();
  const out = await img.saveAsync({ compress: 0.8, format: SaveFormat.JPEG, base64: true });
  if (!out.base64) throw new Error("Couldn't read that photo.");
  return { uri: out.uri, base64: out.base64.replace(/^data:[^,]+,/, "") };
}
