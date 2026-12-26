# Everything it can do

This file is written by `npm run features` from the lists the app runs on.

| | |
|---|---|
| Wishes the agent passes to the courier | 130 |
| Questions the agent answers | 51 |
| Tools on the four pages | 170 |
| Same tool on another page, counted once | −23 |
| **Different things** | **328** |

How to read the number: a wish is one instruction a customer can give by tap or in their own words, and it reaches the courier's TMS note after a clear yes. A question is one thing they can ask about their own order. 10 of the desk's tools are ready-made replies. Every entry has its own check: `npm test` sends each wish and question through the whole agent in four languages, and `npm run test:browser` clicks each tool in Chrome.

## What customers can tell the courier

**Finding the door**

- Use the main gate
- Use the back gate
- Use the side entrance
- The van cannot enter my lane, please walk in
- The road in front is closed, use the other side
- The map pin is wrong, follow the written address
- Look for my nameplate on the door
- There is no nameplate, check the house number
- My home is above the shop
- My home is behind the front building
- It is the corner house
- It is the last house in the lane
- My door is in the basement
- I am on the ground floor
- I am on the top floor
- The building is new and not on maps
- There is construction at the entrance
- Ask at the nearby shop for directions
- Ask the guard for the way to my flat
- You can park inside
- Please park outside, vehicles are not allowed in
- The light outside my door will be on
- The stairs are at the side of the building
- The towers look alike, check the wing letter

**Getting in**

- Use the intercom at the gate
- The intercom does not work
- The guard will ask you to sign the visitor register
- I have told the guard to let you in
- Use the service lift
- The lift is not working
- The lift does not stop at my floor, walk up one floor
- There is no lift, only stairs
- I will come to the gate
- I will come to the lobby
- I will come to the main road
- I will lower a basket from the balcony
- This is my office, ask for me by name
- Carry your company ID, the gate checks it
- Please leave your shoes outside

**Bell and knocking**

- Do not ring the bell, please knock
- The bell does not work, please knock
- Please knock loudly
- Please knock softly
- Ring the bell twice
- Please wait a few minutes at the door
- A baby is sleeping, please be quiet
- I work nights and sleep by day, ring for longer
- Send me a message when you arrive
- If nobody opens, call me before you leave
- Give a missed call when you reach
- Call out my name at the gate
- I may be on a work call, ring once and wait

**Who is at home**

- An elderly person will open the door, please be patient
- I use a wheelchair, please come up to the door
- I am hard of hearing, please message me
- I cannot see well, please say who you are and the amount
- I cannot speak, please write or type
- I am pregnant, please bring it up to the door
- Someone is unwell at home, please wear a mask
- Hand it over at the door, please do not come inside
- Do not hand it to a child
- Give it only to me
- The name on the door is my landlord's
- My house help will open the door
- Ask the courier to speak in Hindi
- Ask the courier to speak in English
- Ask the courier to speak in Tamil

**Animals**

- There is a dog, wait until I hold it
- Keep the door closed, my cat runs out
- There are monkeys outside, never leave the parcel alone

**Handing it over**

- Do not leave it outside the door
- Bring it to my door, not to the road
- Do not give it to a neighbour
- Do not leave it with the guard
- Take a photo of the sealed parcel first
- Let me look at the seal first
- Let me read the label before I pay
- Please put it just inside the door
- Put it down and keep a distance
- Please bring a receipt
- I will sign only after I get the parcel
- Please carry a pen
- I will tell the delivery code only after I see the parcel

**Looking after the parcel**

- It is fragile, handle it with care
- It is heavy, two people may be needed
- Keep it upright
- Cover it if it rains
- Please do not throw or drop it
- Keep it out of the sun
- I need it urgently for a medical reason
- It is a surprise gift, do not say what is inside
- Do not read the item name aloud
- Do not say the amount in front of others
- My doorway is narrow for a big box
- Do not bend or fold it

**Paying at the door**

- Bring a UPI QR code if you have one
- Bring a card machine if you have one
- The cash is with the guard
- The person at home has the cash
- I will pay in small notes, please allow time to count
- Part of the money will be in coins
- Count the cash in front of me

**Timing at home**

- Come early in the slot
- Come towards the end of the slot
- If it is prayer time, wait a few minutes
- Please avoid lunch time
- I go out for school pickup, call first
- I have to leave after that, please be on time
- Only in office hours, the office closes after that
- The gate is locked at night, come before that
- There are power cuts, the lift and bell may be off
- The street gets crowded on market day
- The road may be closed for the festival
- There is a wedding here, ask for me by name
- Someone is studying for an exam, please keep it quiet

**Watch your step**

- The stairs are dark, carry a torch
- The stairs are narrow and steep
- One step is broken, walk carefully
- The floor may be wet and slippery
- The entrance is low, mind your head
- The lane floods when it rains
- There is an open drain in front of the house
- There is a loose wire near the entrance, stay clear
- The road up to my home is steep
- The road is dug up, walk the last part

**Phone and kindness**

- The network is weak here, please call twice
- If my phone is busy, just ring the bell
- I reject unknown numbers, message me first
- There is drinking water here for you, please have some
- No hurry, please drive safely

## What customers can ask

**My order**

- What is my order number?
- Which brand is this order from?
- Is this order paid already?
- Which address do you have?
- What is booked right now?
- Can I get an invoice?
- Is there a warranty?
- How many parcels are coming?
- Which phone number is on this order?

**The failed visit**

- Why did the delivery fail?
- When did the courier try?
- How many attempts have been made?
- What happens if I do not reply?
- How long will you keep my parcel?
- Is there a fee to deliver again?

**Day and time**

- Which days can I choose?
- Can it come today?
- Do you deliver on Sunday?
- What is the latest day I can choose?
- Can I change the day after booking?
- What if the courier does not come?
- Will it come if it rains?
- Do you deliver on a public holiday?
- Can someone else receive it?

**Money**

- Can I pay by UPI at the door?
- Can I pay by card at the door?
- How do I know a payment link is safe?
- Can I pay part now and part later?
- Do you take a cheque?
- Will the courier have change?
- Do I have to tip the courier?
- If I return it, when does my money come back?

**Safety**

- What is a door word?
- Should I share an OTP?
- What if the courier asks for extra money?
- What if the seal is broken?
- Who can read this chat?
- What is the courier's name?
- Can I have the courier's phone number?
- Is there proof that the courier came?

**This chat**

- Which languages do you understand?
- Are you a real person?
- How soon will a person reply?
- Can I come back to this chat later?
- Can I talk instead of typing?
- How can I show you exactly where my door is?

**Returns**

- Does it cost anything to send it back now?
- Can I undo a return?
- If it goes back, can I order again?
- Can you deliver to another city?
- Can I collect it myself?

## Tools: NDR desk

**Move through the work**

- Next conversation: opens the one below in the list (J)
- Previous conversation: opens the one above in the list (K)
- Longest waiting customer: opens whoever has waited most for a person (N)
- Somebody is at the door now: opens a customer who says a stranger is at the door (D)
- Back to the one before: switches between the last two conversations (B)
- Search: puts the cursor in the search box (/)
- Write a reply: puts the cursor in the reply box (R)
- Overview: closes the conversation and shows the day so far (H)

**Choose what the list shows**

- Longest wait first: orders the list by who has gone longest without news
- Highest value first: orders the list by the money at stake
- Group by area: puts neighbours together, ordered by pincode
- Group by failure reason: puts the same problem together, so one answer fits many
- Cash orders only: hides orders already paid online
- Orders above ₹2,000: hides smaller orders
- Starred only: shows only the conversations you starred
- Complaints about a courier: shows only customers who complained about how a courier behaved
- Others in this area: finds everyone with the pincode of the open conversation
- Others from this brand: finds this brand’s other failed deliveries
- Others with this problem: finds everyone with the same failure reason
- Remember these filters: keeps the current filters and search as your own view
- My own view: brings back the filters you kept (V)
- Clear all filters: shows the whole list again (C)
- What is this list worth?: adds up the cash and prepaid value of the rows shown
- Where are they?: counts the rows shown by city and pincode
- What goes wrong here?: counts the rows shown by failure reason

**This conversation**

- Star or unstar: keeps it at the top of your list (S)
- Private note: writes a note only you see, in this browser (E)
- Remind me in 15 minutes: brings this conversation back to you (L)
- How long has it been?: shows how long the customer has waited, and since the failed visit
- Hand-over summary: a short account a colleague can read in ten seconds (U)
- Read the chat aloud: reads the last messages in the customer’s language
- Find a word in the chat: marks every place the word appears (F)
- Only the customer’s words: hides the agent’s and the desk’s messages
- Wider chat: hides the shipment panel beside the chat
- See the area in 3D: opens the world map at the door pin, or at the pincode’s area

**Copy, save and print**

- Copy the AWB: the parcel number, ready to paste (A)
- Copy the address: name, address and pincode, as on a label
- Copy the courier brief: slot, cash, change, door pin and wishes, for the hub
- Copy the whole chat: every message with its time
- Copy a link for a colleague: opens this same conversation on their desk
- Save the chat as a file: a text file for a dispute or a refund team
- Print this conversation: shipment, chat and timeline on paper

**Write to the customer, in their language**

- I am reading your messages: tells them a person is here now
- Thank you for waiting: tells them you are checking with the hub
- Sorry about the failed delivery: an apology without a promise
- Ask for a landmark: a shop, school or temple nearby
- Ask for a day and time: morning, afternoon or evening
- Keep your phone on: so the courier can reach them
- Who will receive it?: asks for the name of the person at home
- Remind them of the door word: do not pay before the courier says it
- Try again or send back?: asks for a clear choice, and changes nothing yet
- All settled: closes politely and leaves the door open
- Bring back what I had typed: undoes the last ready-made reply

**Your shift**

- Save the list as a spreadsheet: every row shown, ready for Excel
- Print the list: a call sheet with space to tick and write
- Shift notes: what the next person should know, kept in this browser (W)
- What have I done today?: conversations you opened, answered and settled from this browser
- Sound for a new waiting customer: a short tone when somebody starts to wait
- Pop-up for a new waiting customer: shows even while you work in another window
- Waiting count in the tab: shows the number in the browser tab’s title
- Mark long waits: colours customers who have waited over 30 minutes
- Stop the list from moving: pauses live updates while you read or call
- Update now: asks the server for the newest state

**How the desk looks**

- Hide names and addresses: for a shared screen or a visitor
- Cover the screen: blurs everything while you step away; press any key to return (X)
- Larger text: everything about a fifth larger
- Fit more rows: smaller rows, so more customers fit on the screen
- Dark desk: easier on the eyes at night
- Stronger contrast: darker text and clearer lines
- Full screen: hides the browser’s own bars
- What it has learned: times customers choose, new words, and a switch to turn it off
- Keyboard shortcuts: all keys on one page (?)

## Tools: Customer’s phone

**Easier to read**

- Larger text
- Stronger contrast
- Dark screen
- More space between lines
- No moving parts
- Bigger buttons
- Blur the chat when others are near

**Listen and speak**

- Read the last message aloud
- Read my delivery plan aloud
- Stop reading
- Speak instead of typing
- Sound when a message comes
- Keep the screen on

**At the door**

- Show my door word big
- Show my order number big
- Which notes should I keep?
- How long until it comes?
- Is this message a trick?
- Before I open the door
- Show the code of my door

**Keep and share**

- Add it to my calendar
- Send a card to whoever is at home
- Send the plan to my family
- Copy the plan
- Copy my order number
- Print a slip for the door
- Save this chat

**Find in this chat**

- Find a word
- Go to what I agreed
- Go to the first message

## Tools: World map

**Look at it differently**

- From straight above: a flat view, as on a paper map (2)
- From the street: low beside the door, as the courier sees it (3)
- Turn north up: so the map matches a compass (N)
- Circle the door: slowly turns around the door to show every side (O)
- Which heights are real?: green roofs have a recorded height; the others are estimates (G)
- Hide buildings: shows the lanes that buildings cover (B)
- Hide names: a clean picture without labels (T)
- Steeper hills: doubles the height, so slopes are easy to see
- Light as it is there now: day, sunset or night from the real position of the sun
- Scale bar: shows how long 100 metres are on screen
- Save battery: fewer pixels and no shadows, for older phones
- Only the map: hides the panels
- Full screen: hides the browser’s own bars

**Measure**

- Measure a distance: tap points along a lane or a wall (M)
- Measure an area: tap the corners of a plot or a yard
- Five minutes on foot: a 400 metre circle around the door
- Road against straight line: how much longer the road is than the direct way
- How high is the door?: metres above the sea
- Hills on the way: the highest and lowest point of the route, and the total climb
- Tallest building nearby: a tower to look out for, within 500 metres
- How crowded is it?: buildings within 50, 100, 250 and 500 metres
- Who mapped these buildings?: how many come from people, Google or Microsoft, and how many heights are estimates
- When does it get dark there?: sunrise and sunset at the door today

**Help somebody find the door**

- Landmarks near the door: named places close by, with distance and direction (L)
- Which street is it on?: the nearest named street, and how far the door is from it
- Describe the way: a short text a courier can follow without a map
- Copy a message for the courier: door code, landmark and link in one text
- Where am I?: your own position, and how far the door is
- Put the door in the middle: moves the door to the centre of the screen
- Back to the last place: returns to where the map was before (Backspace)
- Keep this place: saves it under a name, in this browser (K)
- My places: everything you kept

**The route**

- Drive it the other way: from the door back to the start
- What does a failed visit cost?: distance and time for one more attempt, there and back
- Read the turns aloud: for the driver, one after another
- Copy the turns: turn by turn, as text
- Save the route as a file: gPX, for a satnav or another map app
- Start it in Google Maps: opens live navigation on your phone

**Keep and share**

- Copy a link to this view: opens the same place for somebody else (C)
- Copy the coordinates: latitude and longitude of the door
- Open in another map app: hands the door to the map app on your phone
- Save a picture: what you see now, with the map credits (S)
- Print it: map, door code and turns on paper
- Keyboard shortcuts: all keys on one page (?)

## Tools: Delivery street

**Light and weather**

- Set the hour: a slider from midnight to midnight, with real sun and street lamps (H)
- The same light as India now: uses the clock in Gurugram
- Let a day go by: morning to night and back in half a minute
- Rain: the day a courier is most often late (R)
- Winter fog: north India in January: the house number is hard to see (F)

**Camera**

- Show me everything: visits every stop by itself (T)
- Walk with the courier: stays behind the courier’s shoulder (C)
- Through the customer’s eyes: what the customer sees from the balcony (E)
- Plan view: the whole street from straight above (P)

**The story**

- Pause: holds the street still while you talk (Space)
- Slow motion: a quarter of the speed, to explain a step (S)
- Replay the failed visit: knock, wait, look around, leave
- Replay a good delivery: knock, door word, parcel, goodbye
- Replay a return: what happens when the customer says no

**On screen**

- Hide the labels: a clean street, for a picture or a film
- Only the street: hides every panel
- Save a picture: what you see now, with the map credit
- Read this stop aloud: speaks the text on the card
- Larger text: easier to read from the back of a room (B)
- Save battery: fewer pixels, for older laptops and phones
- How smoothly does it run?: pictures a second, and what is being drawn
- Copy a link to this stop: opens the street at the same place
- Full screen: hides the browser’s own bars
- Keyboard shortcuts: all keys on one page (?)
