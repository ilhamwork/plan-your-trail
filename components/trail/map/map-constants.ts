export const TILE_URLS = {
  osm: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
  osm3D: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
  osmDark:
    "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}",
  osmDarkLabels:
    "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}",
  satellite:
    "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
  terrainDem:
    "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png",
}

export const ATTRIBUTIONS = {
  osm: "&copy; OpenStreetMap",
  osmDark: "&copy; Esri &copy; OpenStreetMap",
  satellite: "&copy; Esri",
}

export const ROUTE_LINE_COLORS = {
  default: "#1B4332",
  dark: "#52B788",
  satellite: "#E76F51",
} as const
