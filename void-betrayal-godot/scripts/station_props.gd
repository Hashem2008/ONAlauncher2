## Where the detailed props (assets/models/props/*.glb) stand in the station.
## px = station map pixels (60 px = 1 m). rot: 0 faces south (the camera), 90 faces east, -90 west, 180 north.
## hide: decor indices (station.json) whose plain box / table mesh is replaced by a prop (their collider stays).
## solid: extra footprint in px (w, d) for props that are not on an existing decor collider.
class_name StationProps

const HIDE_BOX := [6, 7, 8, 11, 12, 13, 16, 17, 18, 19, 20, 21, 22]      # rect decor -> dcN
const HIDE_TABLE := [1, 2, 3, 4, 14, 15, 28, 29]                                      # circle decor -> ttopN / tlegN

# [prop, px, py, rot, scale, solid_w, solid_d]
const LIST := [
	# Command Deck
	["wall_screen", 1330, 106, 0, 1.0, 0, 0], ["wall_screen", 2070, 106, 0, 1.0, 0, 0],
	["reactor_ring", 1450, 250, 0, 0.45, 0, 0], ["reactor_ring", 1950, 250, 0, 0.45, 0, 0],
	["reactor_ring", 1450, 600, 0, 0.45, 0, 0], ["reactor_ring", 1950, 600, 0, 0.45, 0, 0],
	["chair", 1560, 330, 25, 0.9, 0, 0], ["chair", 1840, 330, -25, 0.9, 0, 0],
	["chair", 1700, 560, 180, 0.9, 0, 0],
	["floor_light", 1290, 720, 0, 1.0, 0, 0], ["floor_light", 2110, 720, 0, 1.0, 0, 0],
	["bench", 1700, 715, 180, 1.0, 0, 0],
	# Hydroponics
	["pipe_run", 400, 156, 0, 1.0, 0, 0], ["pipe_run", 560, 156, 0, 1.0, 0, 0],
	["planter", 425, 370, 90, 1.5, 0, 0], ["planter", 425, 510, 90, 1.5, 0, 0],
	["planter", 575, 370, 90, 1.5, 0, 0], ["planter", 575, 510, 90, 1.5, 0, 0],
	["planter", 725, 370, 90, 1.5, 0, 0], ["planter", 725, 510, 90, 1.5, 0, 0],
	# Turret Bay
	["wall_screen", 2650, 156, 0, 1.0, 0, 0], ["wall_screen", 2950, 156, 0, 1.0, 0, 0],
	["console_desk", 2800, 420, 0, 1.3, 0, 0], ["chair", 2800, 330, 0, 0.9, 0, 0],
	# Core Reactor
	["reactor_ring", 270, 1100, 0, 1.2, 0, 0],
	["pipe_run", 200, 856, 0, 1.0, 0, 0], ["pipe_run", 340, 856, 0, 1.0, 0, 0],
	["floor_light", 90, 1310, 0, 1.0, 0, 0],
	# Security Hub
	["console_desk", 830, 930, 0, 1.0, 0, 0], ["wall_screen", 700, 904, 0, 1.0, 0, 0],
	["wall_screen", 960, 904, 0, 1.0, 0, 0], ["chair", 830, 1005, 180, 0.9, 0, 0],
	# Med Lab
	["med_bed", 1290, 1080, 90, 1.0, 0, 0], ["med_bed", 1510, 1080, 90, 1.0, 0, 0],
	["wall_screen", 1300, 956, 0, 1.0, 0, 0], ["wall_screen", 1500, 956, 0, 1.0, 0, 0],
	# Data Center
	["server_rack", 2090, 1150, 0, 1.0, 0, 0], ["server_rack", 2150, 1150, 0, 1.0, 0, 0],
	["server_rack", 2210, 1150, 0, 1.0, 0, 0],
	["server_rack", 1990, 978, 0, 1.0, 48, 42], ["server_rack", 2050, 978, 0, 1.0, 48, 42],
	["floor_light", 1990, 1320, 0, 1.0, 0, 0],
	# Life Support
	["barrel_set", 2650, 950, 0, 0.9, 0, 0], ["barrel_set", 2760, 950, 0, 0.9, 0, 0],
	["wall_screen", 2650, 856, 0, 1.0, 0, 0], ["wall_screen", 2850, 856, 0, 1.0, 0, 0],
	["pipe_run", 2750, 856, 0, 0.9, 0, 0],
	# Observatory
	["pipe_run", 3534, 930, -90, 1.0, 0, 0], ["pipe_run", 3534, 1080, -90, 1.0, 0, 0],
	["pipe_run", 3534, 1230, -90, 1.0, 0, 0],
	["telescope", 3330, 960, 0, 1.0, 100, 70], ["telescope", 3330, 1230, 0, 1.0, 100, 70],
	# Cryo Bay
	["cryo_pod", 375, 1660, 0, 1.0, 0, 0], ["cryo_pod", 485, 1660, 0, 1.0, 0, 0],
	["cryo_pod", 595, 1660, 0, 1.0, 0, 0], ["cryo_pod", 705, 1660, 0, 1.0, 0, 0],
	["wall_screen", 520, 1556, 0, 1.0, 0, 0], ["floor_light", 330, 1970, 0, 1.0, 0, 0],
	# Power Grid
	["power_box", 1265, 1750, -90, 1.4, 0, 0], ["power_box", 1265, 1850, -90, 1.4, 0, 0],
	["power_box", 1385, 1750, 90, 1.4, 0, 0], ["power_box", 1385, 1850, 90, 1.4, 0, 0],
	["wall_screen", 1250, 1556, 0, 1.0, 0, 0], ["pipe_run", 1420, 1556, 0, 1.0, 0, 0],
	# Cargo Hold
	["crate_stack", 2250, 1625, 0, 1.0, 78, 60], ["barrel_set", 2000, 1990, 0, 1.0, 60, 36],
	["pipe_run", 1850, 1556, 0, 1.0, 0, 0], ["pipe_run", 2250, 1556, 0, 1.0, 0, 0],
	# Shield Control
	["wall_screen", 2700, 1556, 0, 1.0, 0, 0], ["wall_screen", 2900, 1556, 0, 1.0, 0, 0],
	["console_desk", 2825, 1775, 0, 1.4, 0, 0], ["chair", 2825, 1860, 180, 0.9, 0, 0],
	# Comms Array
	["dish", 2225, 2340, 0, 1.0, 0, 0], ["wall_screen", 2080, 2206, 0, 1.0, 0, 0],
	["wall_screen", 2380, 2206, 0, 1.0, 0, 0], ["floor_light", 2030, 2470, 0, 1.0, 0, 0],
]

## extra solid rectangles (px) for the navigation grid
static func solid_rects() -> Array:
	var out: Array = []
	for e in LIST:
		if e[5] > 0:
			out.append(Rect2(e[1] - e[5] / 2.0, e[2] - e[6] / 2.0, e[5], e[6]))
	return out
